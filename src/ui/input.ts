import type { Input, Weapon } from '../game/types.ts';
import type { Settings } from './settings.ts';

const RAD_PER_PX = 0.0022, DRAG_PER_PX = 0.0042, PITCH_MAX = 1.45, HIDE_YAW = 35 * Math.PI / 180, HIDE_PITCH = 30 * Math.PI / 180;
/** Some browsers report one huge movementX right after locking or on window edges. */
const SPIKE = 350;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class Controls {
  yaw = 0; pitch = 0;
  mode: 'lock' | 'drag' = 'lock';
  enabled = false;
  onUnlock?: () => void;
  onKey?: (k: 'pause' | 'tab-down' | 'tab-up') => void;

  private held = new Set<string>();
  private use = false; private fire = false; private crouch = false; private light = false;
  private pick: Weapon | null = null;
  private wheelNext: Weapon = 'pulse';
  private dragging = false; private lastX = 0; private lastY = 0;
  private lockedAt = -1e9; private swallowClick = false;
  private off = new AbortController();

  constructor(private canvas: HTMLCanvasElement, private settings: () => Settings) {
    const o = { signal: this.off.signal };
    addEventListener('keydown', e => this.keydown(e), o);
    addEventListener('keyup', e => {
      this.held.delete(e.code);
      if (e.code === 'Tab') this.onKey?.('tab-up');
    }, o);
    addEventListener('blur', () => this.clear(), o);
    document.addEventListener('pointerlockchange', () => {
      if (this.locked) { this.lockedAt = performance.now(); return; }
      this.clear();
      if (this.mode === 'lock') this.onUnlock?.();
    }, o);
    document.addEventListener('mousemove', e => { if (this.locked) this.look(e.movementX, e.movementY, RAD_PER_PX); }, o);
    canvas.addEventListener('pointerdown', e => {
      if (!this.enabled || e.button !== 0) return;
      if (this.locked) {
        if (!this.swallowClick && performance.now() - this.lockedAt > 150) this.fire = true;
        this.swallowClick = false;
        return;
      }
      if (this.mode === 'lock') { this.swallowClick = false; void this.requestLock(); return; }
      this.dragging = true; this.lastX = e.clientX; this.lastY = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    }, o);
    canvas.addEventListener('pointermove', e => {
      if (!this.dragging || this.locked) return;
      this.look(e.clientX - this.lastX, e.clientY - this.lastY, DRAG_PER_PX);
      this.lastX = e.clientX; this.lastY = e.clientY;
    }, o);
    for (const t of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(t, () => { this.dragging = false; }, o);
    canvas.addEventListener('contextmenu', e => e.preventDefault(), o);
    addEventListener('wheel', e => {
      if (!this.enabled || !e.deltaY) return;
      this.pick = this.wheelNext; // two weapons, so either direction swaps
    }, { ...o, passive: true });
  }

  get locked() { return document.pointerLockElement === this.canvas; }

  /** Call from a click. Resolves false, and switches to drag-look, when the browser refuses. */
  async requestLock(): Promise<boolean> {
    if (this.settings().dragLook) { this.mode = 'drag'; if (this.locked) document.exitPointerLock(); return false; }
    if (this.locked) { this.mode = 'lock'; return true; }
    if (!this.canvas.requestPointerLock) { this.mode = 'drag'; return false; }
    let ok = await this.tryLock();
    if (!ok && this.lockWorked) { // browsers refuse for about a second after the player presses Esc
      await new Promise(r => setTimeout(r, 1300)); ok = await this.tryLock();
    }
    if (ok) this.lockWorked = true;
    this.mode = ok ? 'lock' : 'drag';
    return ok;
  }
  private lockWorked = false;
  private tryLock(): Promise<boolean> {
    return new Promise<boolean>(done => {
      const stop = new AbortController(), end = (v: boolean) => { stop.abort(); clearTimeout(timer); done(v); };
      const timer = setTimeout(() => end(this.locked), 1200);
      document.addEventListener('pointerlockchange', () => end(this.locked), { signal: stop.signal });
      document.addEventListener('pointerlockerror', () => end(false), { signal: stop.signal });
      try {
        const r = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        r?.then(() => end(true), () => end(false));
      } catch { end(false); }
    });
  }

  release() { this.dragging = false; if (this.locked) document.exitPointerLock(); }
  setView(yaw: number, pitch: number) { this.yaw = wrap(yaw); this.pitch = clamp(pitch, -PITCH_MAX, PITCH_MAX); }

  clear() {
    this.held.clear(); this.dragging = false;
    this.use = this.fire = this.crouch = this.light = false; this.pick = null;
  }

  sample(hidden: { face: number } | null): Input {
    if (hidden) {
      this.yaw = wrap(hidden.face + clamp(wrap(this.yaw - hidden.face), -HIDE_YAW, HIDE_YAW));
      this.pitch = clamp(this.pitch, -HIDE_PITCH, HIDE_PITCH);
    }
    const h = (...k: string[]) => this.enabled && k.some(c => this.held.has(c)) ? 1 : 0;
    const out: Input = {
      moveX: h('KeyD', 'ArrowRight') - h('KeyA', 'ArrowLeft'), moveZ: h('KeyW', 'ArrowUp') - h('KeyS', 'ArrowDown'),
      yaw: this.yaw, pitch: this.pitch, sprint: !!h('ShiftLeft', 'ShiftRight'),
      crouchEdge: this.crouch, useEdge: this.use, fireEdge: this.fire, lightEdge: this.light, select: this.pick
    };
    if (this.pick) this.wheelNext = this.pick === 'echo' ? 'pulse' : 'echo';
    this.use = this.fire = this.crouch = this.light = false; this.pick = null;
    return out;
  }

  dispose() { this.off.abort(); this.clear(); this.release(); }

  private look(dx: number, dy: number, scale: number) {
    if (!this.enabled || Math.abs(dx) > SPIKE || Math.abs(dy) > SPIKE) return;
    const s = this.settings(), k = scale * s.sensitivity;
    this.setView(this.yaw - dx * k, this.pitch - dy * k * (s.invertY ? -1 : 1));
  }

  private keydown(e: KeyboardEvent) {
    if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
    const c = e.code;
    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c)) e.preventDefault();
    if (e.repeat) return;
    this.held.add(c);
    if (c === 'KeyE') this.use = true;
    else if (c === 'KeyC') this.crouch = true;
    else if (c === 'KeyF') this.light = true;
    else if (c === 'Digit1') this.pick = 'echo';
    else if (c === 'Digit2') this.pick = 'pulse';
    else if (c === 'Space' && !this.locked) this.fire = true;
    else if (c === 'Tab') this.onKey?.('tab-down');
    else if (c === 'Escape' || c === 'KeyP') this.onKey?.('pause');
  }
}
