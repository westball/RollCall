import '@fontsource/graduate/latin-400.css';
import '@fontsource/courier-prime/latin-400.css';
import '@fontsource/gochi-hand/latin-400.css';
import './ui/styles.css';
import { TICK } from './content/tuning.ts';
import { AudioEngine } from './audio/audio.ts';
import { Store } from './game/save.ts';
import { aimFor, clearSight, createGame, currentGoal, gameFromSave, latestSave, promptFor, retry, skipIntro, step, type Game } from './game/step.ts';
import { Controls } from './ui/input.ts';
import { parseSettings, type Settings } from './ui/settings.ts';
import { UI } from './ui/ui.ts';
import { Stage } from './view/stage.ts';
import { lockers } from './world/level.ts';

type Mode = 'title' | 'play' | 'paused' | 'captured' | 'outro' | 'results' | 'dead';
const canvas = document.querySelector<HTMLCanvasElement>('#view')!, uiRoot = document.querySelector<HTMLElement>('#ui')!;
const nextPaint = () => new Promise<void>(r => { const t = setTimeout(r, 120); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); r(); })); });
const newSeed = () => (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0;

async function boot() {
  const bootAt = performance.now();
  const store = new Store();
  let settings: Settings = parseSettings(store.loadSettings());
  let mode: Mode = 'title', game: Game = createGame(104), acc = 0, last = 0, wait = 0, resuming = false;

  const audio = new AudioEngine();
  const controls = new Controls(canvas, () => settings);
  const ui = new UI(uiRoot, {
    start: () => begin(createGame(newSeed())),
    continueRun: () => { const r = store.loadRun(); if (r?.ok) begin(gameFromSave(r.save)); else toTitle(); },
    replay: () => begin(createGame(newSeed())),
    skipIntro: () => { if (mode === 'play') skipIntro(game); },
    resume: () => void resume(),
    retry: () => { retry(game); stage.sync(game.state); audio.reset(); look(); void resume(); },
    toTitle,
    settings: s => { settings = s; store.saveSettings(s); audio.setVolume(s.volume); stage?.apply(s); ui.setTabOnly(!store.persistent); },
    cue: k => audio.ui(k)
  }, settings);
  ui.showLoading();

  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) { ui.showError('webgl', 'Roll Call needs WebGL 2. Turn on hardware acceleration in the browser settings, or try a current version of Chrome, Edge or Firefox.'); return; }
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  // signs, posters and the attendance sheet are painted with these
  await Promise.race([Promise.allSettled(['40px Graduate', '20px "Courier Prime"', '20px "Gochi Hand"'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 2500))]);
  await nextPaint();
  let stage: Stage;
  try { stage = new Stage(canvas, settings, game.state); await stage.warm(); }
  catch (e) { console.error(e); ui.showError('webgl', 'The graphics could not start. Close other heavy tabs, check that hardware acceleration is on, then try again.'); return; }
  audio.setVolume(settings.volume); ui.setTabOnly(!store.persistent);

  function look() { controls.setView(game.state.player.yaw, game.state.player.pitch); }
  function toTitle(notice?: string) {
    if (mode !== 'title' && mode !== 'results' && game.state.phase !== 'intro') store.saveRun(latestSave(game));
    mode = 'title'; controls.enabled = false; controls.release();
    game = createGame(104); stage.sync(game.state); stage.setTitle(true); audio.reset(); audio.setPaused(false); audio.title(true);
    const run = store.loadRun(); let note = typeof notice === 'string' ? notice : '';
    if (run && !run.ok) { note = 'The saved run could not be read, so it was set aside. Start a new detention.'; store.clearRun(); }
    ui.showTitle({ canContinue: !!run?.ok && run.save.checkpoint !== 'complete', notice: note });
  }
  function begin(g: Game) {
    void audio.unlock().then(ok => { if (!ok) ui.toast('No sound here. Captions carry every clue.'); });
    game = g; audio.reset(); audio.title(false); audio.outro(false); stage.setTitle(false); stage.sync(game.state); look();
    if (game.state.phase === 'complete') { finish(); return; }
    void resume();
  }
  async function resume() {
    if (resuming) return;
    resuming = true; ui.hideAll();
    const locked = await controls.requestLock();
    resuming = false;
    if (!locked && !settings.dragLook) ui.toast('Drag with the mouse to look. Space fires.');
    controls.clear(); controls.enabled = true; audio.setPaused(false);
    mode = 'play'; acc = 0; last = 0;
    if (document.hidden) pause();
  }
  function pause() {
    if (mode !== 'play' || bench) return;
    mode = 'paused'; controls.enabled = false; controls.clear(); controls.release(); acc = 0; audio.setPaused(true);
    if (game.state.phase === 'play') store.saveRun(latestSave(game));
    ui.showPause();
  }
  function finish() { mode = 'results'; controls.enabled = false; controls.release(); ui.showResults({ ticks: game.state.tick, captures: game.state.captures }); }
  controls.onUnlock = pause;
  controls.onKey = k => { if (k === 'pause') pause(); else ui.setMap(k === 'tab-down', game.state); };
  addEventListener('blur', () => { if (!resuming) pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('resize', () => stage.resize());
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault(); if (mode === 'play' && game.state.phase === 'play') store.saveRun(latestSave(game));
    mode = 'dead'; controls.enabled = false; controls.release(); audio.setPaused(true);
    ui.showError('context', 'The browser took the graphics away. Your last checkpoint is safe.');
  });

  const goalNow = () => mode === 'title' ? null : currentGoal(game, { drag: controls.mode === 'drag' });
  function hud(dt: number, yaw: number, pitch: number, drag: boolean) {
    const c = stage.camera, s = game.state;
    ui.hud(s, { prompt: promptFor(game), goal: goalNow()!, aim: aimFor(game, drag), eye: { x: c.position.x, y: c.position.y, z: c.position.z, yaw, pitch, fov: c.fov }, dt, listenerYaw: yaw, drag });
  }
  let bench: ReturnType<typeof import('./dev/bench.ts').createBench> | null = null;
  function tick(input = bench ? bench.input(game) : controls.sample(game.state.player.hidden ? lockers[game.state.player.hidden] : null)) {
    stage.mark(game.state);
    const yaw = input.yaw, pitch = input.pitch;
    step(game, input);
    const s = game.state;
    if (s.player.yaw !== yaw || s.player.pitch !== pitch) look();
    for (const e of game.events) {
      stage.onEvent(e, s); audio.onEvent(e, s); ui.event(e, s);
      if (e.type === 'checkpoint') { store.saveRun(latestSave(game)); ui.setTabOnly(!store.persistent); }
      if (e.type === 'captured') store.saveRun(latestSave(game));
    }
    if (s.phase === 'captured' && mode === 'play') { mode = 'captured'; controls.enabled = false; wait = 0.55; }
    if (s.phase === 'complete' && mode === 'play') {
      mode = 'outro'; controls.enabled = false; controls.release(); store.saveRun(latestSave(game));
      ui.hideAll(); uiRoot.classList.add('cinema'); stage.outro.start(); audio.outro(true);
    }
  }

  function frame(now: number) {
    if (mode === 'dead') return;
    requestAnimationFrame(frame);
    const dt = last ? Math.min(0.25, (now - last) / 1000) : TICK; last = now;
    advance(dt); bench?.frame();
  }
  function advance(dt: number) {
    if (mode === 'outro') {
      stage.drawOutro(dt); audio.update(game.state, { x: 21, y: 1.6, z: 43, yaw: Math.PI, pitch: 0 }, true, dt);
      if (stage.outro.done) { uiRoot.classList.remove('cinema'); finish(); }
      return;
    }
    if (mode === 'results') { stage.drawOutro(0); return; }
    if (mode === 'play') {
      acc += dt;
      for (let n = 0; acc >= TICK && n < 5 && mode === 'play'; n++) { acc -= TICK; tick(); }
      if (acc >= TICK) acc = 0; // discard excess lag
    }
    if (mode === 'captured' && wait > 0 && (wait -= dt) <= 0) { controls.release(); ui.showCaptured(game.state.captureCause, game.state.assist && !game.state.facts.has('lessonDone')); }
    if ((mode as Mode) === 'outro') return;
    const s = game.state, still = mode === 'paused', view = { yaw: controls.yaw, pitch: controls.pitch };
    stage.draw(s, mode === 'play' ? acc / TICK : 1, still ? 0 : dt, view, { title: mode === 'title', settings, goal: goalNow() });
    ui.fps(stage.frame, stage.quality);
    if (mode === 'play') hud(dt, view.yaw, view.pitch, controls.mode === 'drag');
    if (!still) {
      const eye = { x: s.player.pos.x, y: s.player.eye, z: s.player.pos.z };
      audio.update(s, { ...eye, ...view }, !clearSight(game, eye, { x: s.teacher.pos.x, y: 1.6, z: s.teacher.pos.z }), dt);
    }
  }
  toTitle();

  if (import.meta.env.MODE === 'bench') {
    const { createBench } = await import('./dev/bench.ts');
    bench = createBench({ game: () => game, mode: () => mode, quality: stage.quality, frame: stage.frame, canvas, gl: stage.renderer.getContext() as WebGL2RenderingContext, bootMs: performance.now() - bootAt, warmMs: stage.warmMs, programs: () => stage.renderer.info.programs?.length ?? 0, retry: () => { retry(game); stage.sync(game.state); look(); void resume(); } });
    settings = { ...settings, dragLook: true }; setTimeout(() => begin(createGame(104)), 2500);
  }
  if (import.meta.env.DEV) {
    // Development only: stripped from production builds. ?manual stops the loop so tests can step it.
    Object.assign(window, { __rc: { get game() { return game; }, get mode() { return mode; }, stage, audio, controls, tick, advance, begin, store, createGame, gameFromSave, draw: () => stage.draw(game.state, 1, TICK, { yaw: controls.yaw, pitch: controls.pitch }, { title: mode === 'title', settings, goal: goalNow() }), ui, hud: (dt = TICK) => hud(dt, controls.yaw, controls.pitch, false) } });
    if (new URLSearchParams(location.search).has('manual')) { document.title = 'ready'; return; }
  }
  requestAnimationFrame(frame);
}
void boot();
