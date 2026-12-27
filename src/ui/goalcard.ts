/** The objective card and the marker that floats over the next place to go. */
import type { Goal, GoalKind, GoalTarget } from '../game/goals.ts';
import type { Vec3 } from '../game/types.ts';
import type { Settings } from './settings.ts';

export interface Eye extends Vec3 { yaw: number; pitch: number; /** vertical, degrees */ fov: number }
export interface Spot { x: number; y: number; on: boolean; /** arrow direction when off screen, clockwise from up */ dir: number }
/** World point to screen, in fractions of width and height. Points out of view wait at the edge with an arrow. */
export function project(p: Vec3, e: Eye, aspect: number): Spot {
  const dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z, sy = Math.sin(e.yaw), cy = Math.cos(e.yaw), sp = Math.sin(e.pitch), cp = Math.cos(e.pitch);
  const cx = dx * cy - dz * sy, f0 = -dx * sy - dz * cy, up = dy * cp - f0 * sp, fwd = f0 * cp + dy * sp, t = Math.tan(e.fov * Math.PI / 360);
  const nx = cx / (Math.max(fwd, 1e-3) * t * aspect), ny = up / (Math.max(fwd, 1e-3) * t);
  if (fwd > 0.15 && Math.abs(nx) < 0.84 && ny < 0.72 && ny > -0.62) return { x: 0.5 + nx / 2, y: 0.5 - ny / 2, on: true, dir: 0 };
  if (fwd > 0.15 && Math.abs(nx) < 0.84) return { x: 0.5 + nx / 2, y: ny > 0 ? 0.14 : 0.8, on: false, dir: ny > 0 ? 0 : Math.PI };
  const side = cx < 0 ? -1 : 1; // at the side of the shorter turn, below the card and above the devices
  return { x: 0.5 + side * 0.42, y: fwd > 0 ? Math.min(0.6, Math.max(0.5, 0.5 - ny / 2)) : 0.56, on: false, dir: side * Math.PI / 2 };
}

const tick = '<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 13.5l5.5 6L21 3.5"/></svg>';
const ICON: Record<GoalKind, string> = {
  go: '<path d="M7 20V4h10v16M4.5 20h15M14 12.2v.1"/>', use: '<path d="M8 12V6.2a1.4 1.4 0 0 1 2.8 0V11m0-1.2V4.6a1.4 1.4 0 0 1 2.8 0V11m0-4.8a1.4 1.4 0 0 1 2.8 0V14c0 4-1.8 6-4.8 6-2.7 0-3.8-1.3-5.6-4.5L4.8 13.3c.6-1.3 2-1.2 3.2.2"/>',
  shoot: '<circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="1"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/>', hide: '<path d="M7 3.5h10v17H7zM9.5 7h5M9.5 9.5h5M9.5 12h5M14.8 15.5v2"/>'
};
const svg = (k: GoalKind) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

export class GoalCard {
  private id = ''; private goal: Goal | null = null; private wait = 0; private big = 0; private html = ''; private n = -1; private age = 0;
  /** Seconds the marker stays bright in the subtle setting. */ private fresh = 0;
  constructor(private card: HTMLElement, private mark: HTMLElement, private ref: HTMLElement, private say: HTMLElement, private cue: (k: 'type' | 'open') => void) {}
  reset() { this.id = ''; this.goal = null; this.wait = this.big = 0; this.html = ''; this.n = -1; this.card.className = 'goal'; this.card.replaceChildren(); this.say.textContent = ''; }

  update(goal: Goal, dt: number, open: boolean, help: Settings['objectiveHelp']) {
    this.age += dt;
    if (!this.id) { this.show(goal, true); }
    else if (goal.id !== this.id && this.wait <= 0) { // tick off the old one first, then turn the page
      this.wait = 1.5; this.id = goal.id; this.card.classList.add('done', 'big'); this.cue('type');
      if (this.goal) this.render({ ...this.goal, steps: this.goal.steps.map(s => ({ ...s, done: true, active: false })), alert: null, tip: null, progress: this.goal.progress && { n: this.goal.progress.of, of: this.goal.progress.of } }, 'Done');
    } else if (this.wait > 0) { if ((this.wait -= dt) <= 0) { this.id = ''; this.show(goal, false); } }
    else {
      const n = goal.progress?.n ?? -1; if (this.n >= 0 && n > this.n) { this.big = 3; this.cue('type'); } this.n = n;
      this.goal = goal; this.big = Math.max(0, this.big - dt); this.fresh = Math.max(0, this.fresh - dt);
      this.render(goal, this.big > 0 && this.age < 7 ? 'New objective' : 'Objective');
    }
    const large = this.big > 0 || this.wait > 0 || open;
    this.card.classList.toggle('big', large); this.card.classList.toggle('on', help !== 'off' || large);
    this.card.classList.toggle('titleonly', help === 'subtle' && !large && !goal.alert);
  }
  private show(goal: Goal, first: boolean) {
    this.id = goal.id; this.goal = goal; this.big = 6; this.fresh = 9; this.age = 0; this.n = goal.progress?.n ?? -1; this.html = ''; this.card.classList.remove('done');
    this.render(goal, 'New objective'); this.card.classList.remove('fresh'); void this.card.offsetWidth; this.card.classList.add('fresh');
    if (!first) this.cue('open');
    this.say.textContent = `New objective: ${goal.title}. ${goal.steps.filter(s => !s.done).map(s => s.text).join('. ')}`;
  }
  /** All text comes from this game's own tables, never from outside. */
  private render(g: Goal, label: string) {
    const p = g.progress ? `<span class="count" aria-label="${g.progress.n} of ${g.progress.of} broken">${Array.from({ length: g.progress.of }, (_, i) => `<i class="${i < g.progress!.n ? 'full' : ''}"></i>`).join('')}${g.progress.n} of ${g.progress.of}</span>` : '';
    const h = `<small>${label}</small><h3>${g.title}${p}</h3><p class="why">${g.why}</p>${g.alert ? `<p class="alert">${g.alert}</p>` : ''}
      <ol>${g.steps.map(s => `<li class="${s.done ? 'ok' : s.active ? 'now' : ''}"><b>${s.done ? tick : ''}</b><span>${s.text}</span></li>`).join('')}</ol>${g.tip && !g.alert ? `<p class="tip">${g.tip}</p>` : ''}`;
    if (h !== this.html) { this.html = h; this.card.innerHTML = h; }
  }

  marker(goal: Goal, e: Eye, aspect: number, o: { help: Settings['objectiveHelp']; open: boolean; hidden: boolean; prompt: boolean }) {
    const show = (o.help === 'full' || (o.help === 'subtle' && this.fresh > 0)) && !(this.wait > 0);
    const m = o.hidden || o.open || !show ? null : goal.next, near = m ? Math.hypot(m.pos.x - e.x, m.pos.z - e.z) : 0;
    // the hand prompt or the doorway itself says it better up close
    const gone = !m || (o.prompt && (m.kind === 'use' || m.kind === 'hide')) || (m.kind === 'go' && near < 1.6);
    this.place(this.mark, gone ? null : m, e, aspect, goal.alert ? 0.4 : 1, near);
    this.place(this.ref, show && !o.hidden && !o.open && !o.prompt ? goal.refuge : null, e, aspect, 0.95, goal.refuge ? Math.hypot(goal.refuge.pos.x - e.x, goal.refuge.pos.z - e.z) : 0);
  }
  private place(el: HTMLElement, m: GoalTarget | null, e: Eye, aspect: number, alpha: number, metres: number) {
    el.hidden = !m; if (!m) { el.dataset.k = ''; return; }
    const lift = m.id.startsWith('anchor') ? 1.2 : m.kind === 'shoot' ? 0.75 : m.kind === 'go' ? 0.55 : 0.6, s = project({ x: m.pos.x, y: m.pos.y + lift, z: m.pos.z }, e, aspect), key = m.id + m.label;
    if (el.dataset.k !== key) { el.dataset.k = key; el.className = `mark ${m.kind}${el === this.ref ? ' refuge' : ''}`; el.innerHTML = `<i class="ptr"></i><span class="tag">${svg(m.kind)}</span><span class="lbl"><b>${m.label}</b> <em></em></span>`; }
    const c = Math.hypot((s.x - 0.5) * aspect, s.y - 0.5); // clear the middle of the screen for aiming
    el.style.left = `${(s.x * 100).toFixed(2)}%`; el.style.top = `${((s.y + (el === this.ref && !s.on ? 0.13 : 0)) * 100).toFixed(2)}%`; el.style.opacity = String(alpha * (s.on ? 0.35 + 0.65 * Math.min(1, c / 0.12) : 1));
    el.classList.toggle('edge', !s.on); el.querySelector<HTMLElement>('.ptr')!.style.transform = `rotate(${s.dir.toFixed(2)}rad) translateY(-1.9em)`;
    const t = `${Math.max(1, Math.round(metres))} m`, em = el.querySelector('em')!; if (em.textContent !== t) em.textContent = t;
  }
}
