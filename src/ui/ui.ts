import '@fontsource/graduate/latin-400.css';
import '@fontsource/courier-prime/latin-400.css';
import '@fontsource/courier-prime/latin-700.css';
import '@fontsource/gochi-hand/latin-400.css';
import './styles.css';
import { DEVICES, LESSONS, LINES, NOTE, SOUND_CAPTIONS, WRONG } from '../content/text.ts';
import { TICK, T } from '../content/tuning.ts';
import type { EventBody, GameEvent, Prompt, State, Vec2, Vec3, Weapon } from '../game/types.ts';
import type { Aim, Goal } from '../game/goals.ts';
import { T3 } from '../world/level.ts';
import { GoalCard, type Eye } from './goalcard.ts';
import { mapSvg } from './map.ts';
import { defaultSettings, type Settings } from './settings.ts';

export interface UIHandlers { start(): void; continueRun(): void; skipIntro(): void; resume(): void; retry(): void; replay(): void; toTitle(): void; settings(s: Settings): void; /** small interface sounds */ cue?(k: 'type' | 'open'): void }
export interface HudInfo { prompt: Prompt | null; goal: Goal; /** what the crosshair is on */ aim: Aim | null; /** the camera, for markers */ eye: Eye; dt: number; listenerYaw: number; drag: boolean }
type Screen = 'title' | 'loading' | 'pause' | 'captured' | 'results' | 'error' | null;
type Pane = 'menu' | 'settings' | 'help' | 'confirm';
interface Caption { el: HTMLElement; arrow: HTMLElement; at: Vec3 | null; left: number; key: string }

const tick = '<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 13.5l5.5 6L21 3.5"/></svg>';
const KEYS: [string, string][] = [
  ['W A S D', 'Move'], ['Mouse', 'Look'], ['Shift', 'Hold to sprint. It is loud'], ['C', 'Crouch. Slow and nearly silent'],
  ['E', 'Use, hide, answer'], ['F', 'Flashlight'], ['1  2  or wheel', 'Choose a device'], ['Left click', 'Fire. Space when you drag to look'],
  ['Tab', 'Hold for the map and full objective'], ['Esc or P', 'Pause']
];
const HELP = [
  ['She sees', 'She has to see you for a moment before she chases. Tall shelves hide you. Standing still in the open does not.'],
  ['She hears', 'Sprinting carries far, walking less, crouching barely. Closed doors stop sound.'],
  ['Hide', 'Green lockers with a bent brass handle have room for you. Break her line of sight first. If she sees you get in, she will open it.'],
  ['Two devices', 'The Echo Caster opens things that listen, and lures her. The Pulse Driver breaks what is open, and stuns her.'],
  ['Roll call', 'When the PA clicks you have two seconds. While the blue bar shrinks, stand still. Looking around is safe.']
];
const SLIDERS: ['sensitivity' | 'brightness' | 'volume', string, number, number, number][] = [
  ['sensitivity', 'Look sensitivity', 0.2, 3, 0.05], ['brightness', 'Brightness', 0.6, 1.8, 0.05], ['volume', 'Volume', 0, 1, 0.05]];
const TOGGLES: ['captions' | 'invertY' | 'dragLook' | 'reducedMotion' | 'reducedFlash' | 'showFps', string][] = [
  ['captions', 'Captions'], ['invertY', 'Invert vertical look'], ['dragLook', 'Hold the mouse button to look'], ['reducedMotion', 'Reduce motion'], ['reducedFlash', 'Reduce flashes'], ['showFps', 'Show frame rate']];
const close = (a: Vec3, b: Vec3, r: number) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < r;
export const clock = (ticks: number) => { const s = Math.floor(ticks * TICK); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export class UI {
  settings: Settings;
  private screenEl!: HTMLElement; private hudEl!: HTMLElement;
  private el: Record<string, HTMLElement> = {};
  private screen: Screen = null; private pane: Pane = 'menu';
  private canContinue = false; private notice = '';
  private openedAt = 0;
  private captions: Caption[] = [];
  private card!: GoalCard; private mapOn = false; private stamWait = 0; private toastLeft = 0;
  private taught = new Set<string>(); private lessons: { key: keyof typeof LESSONS; left: number }[] = []; private lessonAge = 0;
  private wrong = ''; private wrongLeft = 0; private pulse = { stunned: false };
  private last: Record<string, string> = {};

  constructor(private root: HTMLElement, private on: UIHandlers, settings: Settings = defaultSettings()) {
    this.settings = { ...settings };
    root.className = 'rc';
    root.innerHTML = `
      <div class="vignette" aria-hidden="true"></div>
      <div class="hud" hidden>
        <div class="threat" aria-hidden="true"><i></i></div>
        <div class="slats" aria-hidden="true"></div>
        <div class="mark" hidden></div><div class="mark refuge" hidden></div>
        <section class="goal" aria-label="Objective"></section><div class="sr" role="status"></div>
        <div class="mapwrap" hidden></div>
        <div class="pa" hidden><b></b><div class="bar"><i></i></div><span></span></div>
        <div class="cross" aria-hidden="true"><svg viewBox="0 0 48 48"><circle class="sprint" cx="24" cy="24" r="20" pathLength="100"/></svg><i></i></div>
        <div class="aim" hidden></div>
        <div class="prompt" hidden><kbd>E</kbd><span></span></div>
        <div class="hint" hidden></div>
        <div class="lesson" role="status"><b>Tip</b><span></span></div>
        <div class="caps" aria-live="polite"></div>
        <div class="arms">
          <div class="chip" data-w="echo" hidden><svg viewBox="0 0 36 36" aria-hidden="true"><circle class="bg" cx="18" cy="18" r="14"/><circle class="fg" cx="18" cy="18" r="14" pathLength="100"/></svg><span><b>1</b> Echo Caster<small>${DEVICES.echo.does}</small></span></div>
          <div class="chip" data-w="pulse" hidden><span class="pips" aria-hidden="true"><i></i><i></i></span><span><b>2</b> Pulse Driver<small>${DEVICES.pulse.does}</small></span></div>
        </div>
        <button class="skip" type="button" hidden>Skip intro <kbd>Enter</kbd></button>
      </div>
      <div class="screen" hidden></div>
      <div class="toast" role="status"></div>
      <div class="tabonly" hidden>Progress available for this tab only</div>
      <div class="fps" aria-hidden="true" hidden></div>`;
    const q = (s: string) => root.querySelector<HTMLElement>(s)!;
    this.hudEl = q('.hud'); this.screenEl = q('.screen');
    for (const k of ['threat', 'slats', 'goal', 'sr', 'aim', 'lesson', 'mapwrap', 'pa', 'cross', 'prompt', 'hint', 'caps', 'skip', 'toast', 'tabonly', 'fps']) this.el[k] = q('.' + k);
    this.el.echo = q('[data-w=echo]'); this.el.pulse = q('[data-w=pulse]');
    this.card = new GoalCard(this.el.goal, q('.mark'), q('.mark.refuge'), this.el.sr, k => this.on.cue?.(k));
    this.el.skip.addEventListener('click', () => this.on.skipIntro());
    this.screenEl.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]');
      if (b) this.act(b.dataset.do!); else if (this.screen === 'captured') this.act('retry');
    });
    this.screenEl.addEventListener('input', e => this.changed(e.target as HTMLInputElement));
    addEventListener('keydown', this.key);
    this.applySettings();
  }

  dispose() { removeEventListener('keydown', this.key); this.root.replaceChildren(); }
  get visible(): Screen { return this.screen; }
  setSettings(s: Settings) { this.settings = { ...s }; this.applySettings(); }
  /** Frame rate and internal resolution, twice a second. */
  fps(f: { ms: number; scale: number }, quality: string) {
    const now = performance.now(); if (now - this.fpsAt < 500) return; this.fpsAt = now;
    this.el.fps.hidden = !this.settings.showFps; if (this.settings.showFps && f.ms) this.el.fps.textContent = `${Math.round(1000 / f.ms)} fps, ${quality}${f.scale < 1 ? `, ${Math.round(f.scale * 100)}% resolution` : ''}`;
  }
  private fpsAt = 0;
  setTabOnly(on: boolean) { this.el.tabonly.hidden = !on; }

  // ---------- screens ----------
  showTitle(o: { canContinue: boolean; notice?: string }) { this.canContinue = o.canContinue; this.notice = o.notice ?? ''; this.open('title'); }
  showLoading() { this.open('loading'); }
  showPause() { this.open('pause'); }
  showCaptured(cause: string, assist = false) {
    this.open('captured', `<div class="lid top"></div><div class="lid bottom"></div>
      <div class="caught" role="alertdialog" aria-labelledby="cause"><h2 id="cause"></h2>${assist ? '<p>The way to the library is brighter now, and she will take longer to get free.</p>' : ''}
      <button class="btn blue" data-do="retry" type="button">Retry <kbd>Enter</kbd></button></div>`);
    this.screenEl.querySelector('#cause')!.textContent = cause;
  }
  showResults(r: { ticks: number; captures: number }) {
    const [grade, word] = r.captures === 0 ? ['A+', 'Perfect attendance'] : r.captures <= 2 ? ['A', 'Good attendance'] : r.captures <= 5 ? ['B', 'Fair attendance'] : ['C', 'Present, eventually'];
    this.open('results', `<section class="sheet slipcard" aria-labelledby="rh"><h1 id="rh">Dismissed</h1>
      <p class="sub">Detention slip, Room 104</p><div class="grade" aria-label="Grade ${grade}">${grade}</div>
      <dl><dt>Student</dt><dd class="hand">Sam</dd><dt>Time in school</dt><dd>${clock(r.ticks)}</dd><dt>Times caught</dt><dd>${r.captures}</dd><dt>Remarks</dt><dd class="hand">${word}</dd></dl>
      <p class="rows small">Kit ${tick} June ${tick} Sam ${tick} <span class="odd">Sam ${tick}</span></p>
      <div class="acts"><button class="btn" data-do="replay" type="button">Replay</button><button class="btn plain" data-do="toTitle" type="button">Back to title</button></div></section>`);
  }
  showError(kind: 'webgl' | 'context' | 'save', msg: string) {
    const head = { webgl: 'This browser cannot draw the school', context: 'The graphics stopped', save: 'That save cannot be used' }[kind];
    const act = { webgl: ['reload', 'Try again'], context: ['reload', 'Reload from last checkpoint'], save: ['fresh', 'Start fresh'] }[kind];
    this.open('error', `<section class="sheet slipcard" role="alertdialog" aria-labelledby="eh"><h1 id="eh" class="mid">${head}</h1><p class="msg"></p>
      <div class="acts"><button class="btn" data-do="${act[0]}" type="button">${act[1]}</button></div></section>`);
    this.screenEl.querySelector('.msg')!.textContent = msg;
  }
  hideAll() {
    this.screen = null; this.screenEl.hidden = true; this.screenEl.replaceChildren();
    this.hudEl.hidden = false;
    (document.activeElement as HTMLElement | null)?.blur?.();
  }

  private open(s: Exclude<Screen, null>, html?: string) {
    this.screen = s; this.pane = 'menu'; this.openedAt = performance.now();
    this.screenEl.className = `screen ${s}`; this.screenEl.hidden = false;
    this.hudEl.hidden = true;
    if (s !== 'pause') this.resetHud();
    if (html !== undefined) this.fill(html); else this.renderPane();
  }
  private fill(html: string) {
    this.screenEl.innerHTML = html;
    this.screenEl.querySelector<HTMLElement>('[data-first], button')?.focus({ preventScroll: true });
  }
  private renderPane() {
    const s = this.screen;
    if (s === 'loading') { this.screenEl.innerHTML = '<p class="loading" role="status">Taking attendance</p>'; return; }
    const title = s === 'title', back = '<button class="btn plain" data-do="menu" data-first type="button">Back</button>';
    const head = title ? '<h1>Roll Call</h1><p class="sub">Detention, Room 104. Teacher: Ms. Vale</p>' : '<h1>Paused</h1><p class="sub">She is waiting too.</p>';
    let body = '';
    if (this.pane === 'settings') body = `<h2>Settings</h2>${this.settingsHtml()}<div class="acts">${back}</div>`;
    else if (this.pane === 'help') body = `<h2>How to play</h2><dl class="rules">${HELP.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>
      <h2>Controls</h2><dl class="keys">${KEYS.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl><div class="acts">${back}</div>`;
    else if (this.pane === 'confirm') body = `<h2>Start over?</h2><p>You have a run in progress. A new game replaces it.</p>
      <div class="acts"><button class="btn plain" data-do="menu" data-first type="button">Keep my run</button><button class="btn red" data-do="fresh" type="button">Start a new game</button></div>`;
    else if (title) {
      const touch = typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;
      const row = (n: number, name: string, cls = '') => `<li class="${cls}"><span>${n}</span><span class="nm">${name}</span>${tick}</li>`;
      body = `<ol class="rows">${row(1, 'Moreno, Kit')}${row(2, 'Okafor, June')}${row(3, 'Sam')}${row(4, 'Sam', 'odd')}</ol>
        ${this.notice ? '<p class="notice"></p>' : ''}
        ${touch ? '<p class="notice">Roll Call needs a keyboard and mouse. Please open it on a computer.</p>' : ''}
        <nav class="menu">${this.canContinue ? '<button data-do="continueRun" data-first type="button">Continue</button>' : ''}
        <button data-do="start" type="button">${this.canContinue ? 'New game' : 'Answer attendance'}</button>
        <button data-do="help" type="button">How to play</button><button data-do="settings" type="button">Settings</button></nav>
        <p class="foot">Headphones help. Contains a pursuing creature and brief flashes, which you can reduce in Settings.</p>`;
    } else body = `<nav class="menu"><button data-do="resume" data-first type="button">Resume</button><button data-do="help" type="button">How to play</button>
      <button data-do="settings" type="button">Settings</button><button data-do="toTitle" type="button">Leave to title</button></nav><p class="foot">Your last checkpoint is kept.</p>`;
    this.fill(`<section class="sheet p-${this.pane}" aria-label="${title ? 'Roll Call' : 'Paused'}">${this.pane === 'menu' ? head : ''}${body}</section>`);
    const n = this.screenEl.querySelector('.notice'); if (n && this.notice) n.textContent = this.notice;
  }
  private settingsHtml() {
    const s = this.settings;
    return `<div class="set">${SLIDERS.map(([k, l, a, b, st]) => `<label><span>${l}</span><input type="range" id="set-${k}" min="${a}" max="${b}" step="${st}" value="${s[k]}"><output>${Math.round(s[k] * 100)}%</output></label>`).join('')}
      ${TOGGLES.map(([k, l]) => `<label class="tog"><span>${l}</span><input type="checkbox" id="set-${k}" ${s[k] ? 'checked' : ''}></label>`).join('')}
      <label><span>Objective help</span><select id="set-objectiveHelp">${([['full', 'Full: markers and arrows'], ['subtle', 'Subtle: a small card'], ['off', 'Off: only when it changes']] as const).map(([v, n]) => `<option value="${v}" ${s.objectiveHelp === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label><span>Graphics</span><select id="set-graphics">${([['auto', 'Automatic'], ['high', 'High, for gaming PCs'], ['standard', 'Standard'], ['low', 'Low, for older computers']] as const).map(([v, n]) => `<option value="${v}" ${s.graphics === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>`;
  }
  private changed(t: HTMLInputElement) {
    if (!t.id.startsWith('set-')) return;
    const k = t.id.slice(4), v = t.type === 'checkbox' ? t.checked : t.type === 'range' ? Number(t.value) : t.value;
    this.settings = { ...this.settings, [k]: v };
    if (t.type === 'range') (t.nextElementSibling as HTMLElement).textContent = `${Math.round(Number(t.value) * 100)}%`;
    this.applySettings(); this.on.settings({ ...this.settings });
  }
  private applySettings() {
    this.root.classList.toggle('calm', this.settings.reducedMotion);
    this.root.classList.toggle('noflash', this.settings.reducedFlash);
    this.el.caps.hidden = !this.settings.captions;
  }
  private act(a: string) {
    if (a === 'menu' || a === 'settings' || a === 'help') { this.pane = a; this.renderPane(); }
    else if (a === 'start' && this.canContinue) { this.pane = 'confirm'; this.renderPane(); }
    else if (a === 'start' || a === 'fresh') this.on.start();
    else if (a === 'reload') location.reload();
    else if (a === 'continueRun' || a === 'resume' || a === 'retry' || a === 'replay' || a === 'toTitle') {
      if (a === 'retry' && performance.now() - this.openedAt < 350) return; // ignore a key still being mashed
      this.on[a]();
    }
  }
  private key = (e: KeyboardEvent) => {
    if (e.repeat) return;
    if (!this.screen) { if (e.code === 'Enter' && !this.el.skip.hidden) { e.preventDefault(); this.on.skipIntro(); } return; }
    if (this.screen === 'captured' && ['Enter', 'KeyE', 'Space', 'NumpadEnter'].includes(e.code)) { e.preventDefault(); this.act('retry'); }
    else if (e.code === 'Escape' && this.pane !== 'menu') { this.pane = 'menu'; this.renderPane(); }
    else if (e.code === 'Tab') { // keep focus inside the open sheet
      const f = [...this.screenEl.querySelectorAll<HTMLElement>('button, input, select')];
      if (!f.length) return;
      const i = f.indexOf(document.activeElement as HTMLElement), n = i < 0 ? 0 : i + (e.shiftKey ? -1 : 1);
      if (i < 0 || n < 0 || n >= f.length) { e.preventDefault(); f[(n + f.length) % f.length].focus(); }
    }
  };

  // ---------- HUD ----------
  private put(key: string, v: string, f: (v: string) => void) { if (this.last[key] !== v) { this.last[key] = v; f(v); } }
  private show(k: string, on: boolean) { this.put('show' + k, String(on), () => { this.el[k].hidden = !on; }); }
  private resetHud() {
    for (const c of this.captions) c.el.remove();
    this.captions = []; this.last = {}; this.stamWait = 0; this.card.reset(); this.lessons = []; this.wrongLeft = 0; this.el.lesson.classList.remove('on');
    this.setMap(false);
  }

  hud(s: State, o: HudInfo) {
    const p = s.player, t = s.teacher, hid = p.hidden !== null;
    this.show('skip', s.phase === 'intro');
    const help = this.settings.objectiveHelp;
    this.card.update(o.goal, o.dt, this.mapOn, help);
    this.card.marker(o.goal, o.eye, innerWidth / innerHeight, { help, open: this.mapOn, hidden: hid || s.phase !== 'play', prompt: !!o.prompt });
    if (this.mapOn) this.el.mapwrap.innerHTML = mapSvg(s, o.goal);
    this.crosshair(o, help); this.teach(s, o.dt);
    // prompt and hints
    this.show('prompt', !!o.prompt);
    if (o.prompt) this.put('verb', o.prompt.verb, v => { this.el.prompt.lastElementChild!.textContent = v; });
    const hint = !hid ? '' : t.lesson && t.lesson !== 'leave' ? 'Stay still until the light goes out' : t.lesson === 'leave' ? 'Wait for your friends' : '';
    this.show('hint', !!hint); if (hint) this.put('hint', hint, v => { this.el.hint.textContent = v; });
    this.put('hid', String(hid), v => { this.el.slats.classList.toggle('on', v === 'true'); this.el.cross.classList.toggle('off', v === 'true'); });
    // sprint arc: only while used or recovering
    this.stamWait = hid ? 0 : p.sprinting || p.stamina < 0.995 ? 0.6 : Math.max(0, this.stamWait - o.dt);
    // stamina may be stored as 0..1 or as seconds; tuning says a full bar is sprintSeconds
    const stam = Math.min(1, p.stamina > 1 ? p.stamina / T.player.sprintSeconds : p.stamina);
    this.put('stam', this.stamWait > 0 ? stam.toFixed(2) : 'off', v => {
      const c = this.el.cross.querySelector<SVGElement>('.sprint')!;
      c.style.opacity = v === 'off' ? '0' : '1'; if (v !== 'off') c.style.strokeDasharray = `${Number(v) * 100} 100`;
      c.classList.toggle('low', v !== 'off' && Number(v) < 0.25);
    });
    // devices
    this.show('echo', s.facts.has('hasEcho')); this.show('pulse', s.facts.has('hasPulse'));
    for (const w of ['echo', 'pulse'] as Weapon[]) this.put('sel' + w, String(p.weapon === w), v => this.el[w].classList.toggle('sel', v === 'true'));
    for (const w of ['echo', 'pulse'] as Weapon[]) this.put('want' + w, String(help !== 'off' && !o.goal.alert && o.goal.device === w && p.weapon !== w), v => this.el[w].classList.toggle('want', v === 'true'));
    this.put('cool', (1 - p.echoCooldown / T.echo.cooldown).toFixed(2), v => {
      this.el.echo.querySelector<SVGElement>('.fg')!.style.strokeDasharray = `${Math.max(0, Number(v)) * 100} 100`;
      this.el.echo.classList.toggle('ready', Number(v) >= 1);
    });
    this.put('pips', String(p.pulseCharges), v => this.el.pulse.querySelectorAll('i').forEach((e, i) => e.classList.toggle('full', i < Number(v))));
    // roll call panel
    const sc = s.scan, live = s.phase === 'play' && (sc.phase === 'warning' || sc.phase === 'listen');
    this.show('pa', live);
    if (live) {
      this.put('paphase', sc.phase + sc.clueSent, () => {
        this.el.pa.className = `pa ${sc.phase}${sc.clueSent ? ' heard' : ''}`;
        this.el.pa.querySelector('b')!.textContent = sc.phase === 'warning' ? 'Roll call' : sc.clueSent ? 'It heard you' : 'Listening';
        this.el.pa.querySelector('span')!.textContent = sc.phase === 'warning' ? 'Get ready to stop' : sc.clueSent ? 'Move' : 'Stay still';
      });
      // scan.t counts up inside each phase
      const f = sc.phase === 'warning' ? 1 : Math.max(0, 1 - sc.t / T.scan.listen);
      this.el.pa.querySelector<HTMLElement>('.bar i')!.style.transform = `scaleX(${f.toFixed(3)})`;
    }
    // recognition cue
    const hunted = t.mode === 'chase', r = s.phase !== 'play' || hid || t.mode === 'defeated' || t.mode === 'absent' ? 0 : hunted ? 1 : t.recog;
    this.put('rec', r.toFixed(2), v => { this.el.threat.style.opacity = String(Math.min(1, Number(v) * 1.1)); });
    if (r > 0) { this.el.threat.style.transform = `rotate(${this.bearing(p.pos, t.pos, o.listenerYaw).toFixed(3)}rad)`; this.el.threat.classList.toggle('hot', hunted); }
    // captions
    for (const c of [...this.captions]) {
      c.left -= o.dt;
      if (c.left <= 0) { c.el.remove(); this.captions.splice(this.captions.indexOf(c), 1); continue; }
      if (c.at) {
        const near = Math.hypot(c.at.x - p.pos.x, c.at.z - p.pos.z) < 0.6;
        c.arrow.style.visibility = near ? 'hidden' : '';
        c.arrow.style.transform = `rotate(${this.bearing(p.pos, c.at, o.listenerYaw).toFixed(2)}rad)`;
      }
    }
    if (this.toastLeft > 0 && (this.toastLeft -= o.dt) <= 0) this.el.toast.classList.remove('on');
  }
  /** Says which device works on whatever is under the crosshair, or why the last shot did nothing. */
  private crosshair(o: HudInfo, help: Settings['objectiveHelp']) {
    this.wrongLeft = Math.max(0, this.wrongLeft - o.dt);
    const a = o.prompt ? null : o.aim, text = this.wrongLeft > 0 ? this.wrong : a && help !== 'off' ? a.text : '';
    this.show('aim', !!text);
    this.put('aim', text + (this.wrongLeft > 0), () => { this.el.aim.textContent = text; this.el.aim.className = `aim${this.wrongLeft > 0 ? ' no' : a?.ready ? ' yes' : ''}`; });
    this.put('dot', a ? (a.ready ? 'yes' : 'no') : '', v => { this.el.cross.dataset.aim = v; });
  }
  private refuse(text: string) { this.wrong = text; this.wrongLeft = 2.4; }

  // ---------- lessons: one line each, once, at the moment they matter ----------
  private lesson(key: keyof typeof LESSONS, urgent = false) {
    if (this.taught.has(key) || this.settings.objectiveHelp === 'off') return;
    this.taught.add(key); const l = { key, left: 6.5 };
    if (urgent) { this.lessons.unshift(l); this.lessonAge = 9; } else this.lessons.push(l);
  }
  private teach(s: State, dt: number) {
    const p = s.player, t = s.teacher, has = s.facts.has.bind(s.facts), calm = t.mode === 'patrol' || t.mode === 'search' || t.mode === 'investigate';
    if (s.phase === 'play' && has('lessonDone') && !has('defeated')) {
      const d = Math.hypot(p.pos.x - t.pos.x, p.pos.z - t.pos.z);
      if (!p.hidden && calm) this.lesson('light');
      if (p.sprinting && calm) this.lesson('sprint');
      if (!p.hidden && !p.crouched && calm && d < 9 && t.speed > 0) this.lesson('crouch');
      if (has('hasPulse') && !p.hidden && t.mode === 'chase' && d < 10) this.lesson('stun', true);
      if (this.pulse.stunned && t.mode !== 'stunned' && t.immune > 0) this.lesson('immune', true);
      this.pulse.stunned = t.mode === 'stunned';
      if (has('hasPulse') && this.taught.has('stun')) this.lesson('decoy');
    }
    this.lessonAge += dt;
    const l = t.mode === 'chase' && this.lessons[0]?.key !== 'stun' ? undefined : this.lessons[0]; // nobody reads while running
    this.el.lesson.classList.toggle('on', !!l && this.lessonAge > 0.4);
    if (!l) return;
    this.put('lesson', l.key, () => { this.el.lesson.lastElementChild!.textContent = LESSONS[l.key]; });
    if ((l.left -= dt) <= 0) { this.lessons.shift(); this.lessonAge = 0; }
  }

  /** Clockwise angle from straight ahead to a world point. */
  private bearing(from: Vec2, to: { x: number; z: number }, yaw: number) {
    const dx = to.x - from.x, dz = to.z - from.z, s = Math.sin(yaw), c = Math.cos(yaw);
    return Math.atan2(dx * c - dz * s, -dx * s - dz * c);
  }

  private caption(label: string | null, text: string, at: Vec3 | null, secs = 3.2, kind = '') {
    const key = `${label}|${text}`, old = this.captions.find(c => c.key === key);
    if (old) { old.left = secs; old.at = at; return; }
    if (this.captions.length >= 4) this.captions.shift()!.el.remove();
    const el = document.createElement('p'), arrow = document.createElement('i'), body = document.createElement('span');
    el.className = kind ? `cap k-${kind}` : 'cap'; arrow.className = 'arr'; arrow.setAttribute('aria-hidden', 'true');
    if (label) { const b = document.createElement('b'); b.textContent = label + ': '; body.append(b, text); } else body.textContent = `[${text}]`;
    if (at) el.append(arrow);
    el.append(body); this.el.caps.append(el);
    this.captions.push({ el, arrow, at, left: secs, key });
  }

  event(ev: GameEvent, s: State) {
    const e: EventBody = ev;
    const C = SOUND_CAPTIONS, she: Vec3 = { x: s.teacher.pos.x, y: 1.6, z: s.teacher.pos.z };
    switch (e.type) {
      case 'line': {
        const l = LINES[e.line]; if (!l) return;
        const you = l.who === 'sam' && l.label === 'You';
        this.caption(l.label, l.text, you ? null : e.at ?? (l.who === 'vale' ? she : null), 2.4 + l.text.length * 0.05, l.who); break;
      }
      case 'taps': this.caption(null, C.taps, e.at, 3.5, 'friend'); break;
      case 'bell': this.caption(null, C.bell, null); break;
      case 'lockerHandle': this.caption(null, C.handle, she, 2); break;
      case 'noteOut': this.caption('A note', NOTE, e.at, 9, 'friend'); break;
      case 'scan': if (e.phase === 'warning') this.lesson('scan', true); this.caption(null, e.phase === 'warning' ? C.scanWarning : e.phase === 'listen' ? C.scanListen : C.scanEnd, null, e.phase === 'end' ? 1.5 : 2.6, 'pa'); break;
      case 'scanClue': this.caption(null, C.scanClue, null, 3, 'vale'); break;
      case 'step':
        if (e.who === 'teacher' && Math.hypot(e.at.x - s.player.pos.x, e.at.z - s.player.pos.z) < 12) this.caption(null, C.steps, e.at, 1.4, 'quiet');
        break;
      case 'anchorOpen': this.caption(null, C.anchorOpen, null); break;
      case 'anchorClose': this.caption(null, C.anchorClose, null); break;
      case 'pulse':
        if (e.hit === 'closed') { this.caption(null, C.closed, e.to); this.refuse(WRONG.closed); }
        else if (e.hit === 'immune') { this.caption(null, C.immune, e.to); this.refuse(WRONG.immune); }
        else if (e.hit === 'surface' && !s.facts.has('caseOpen') && close(e.to, T3.receiver, 0.6)) this.refuse(WRONG.glassPulse);
        break;
      case 'echo':
        if (e.hit === 'surface' && !s.facts.has('lockBroken') && close(e.to, T3.lock, 0.7)) this.refuse(WRONG.lockEcho);
        break;
      case 'emptyClick': this.refuse(e.weapon === 'echo' ? `Echo ready in ${Math.max(1, Math.ceil(s.player.echoCooldown))} s` : `Pulse ready in ${Math.max(1, Math.ceil(T.pulse.recharge - s.player.pulseRecharge))} s`); break;
      case 'restored': this.resetHud(); break;
    }
  }

  setMap(on: boolean, s?: State) {
    this.mapOn = on; this.el.mapwrap.hidden = !on;
    if (on && s) this.el.mapwrap.innerHTML = mapSvg(s);
  }
  toast(text: string) { this.el.toast.textContent = text; this.el.toast.classList.add('on'); this.toastLeft = 4; }
}
