/** All sound. Reads events and state, never writes gameplay. Voices are local clips; everything else is synthesised here.
 *  Every entry point is safe without an AudioContext: the game then runs silently on its captions. */
import { LINES } from '../content/text.ts';
import { T3, anchorPos, lockers } from '../world/level.ts';
import type { EventBody, GameEvent, RoomId, State, Vec3 } from '../game/types.ts';

const CLIPS = import.meta.glob('../assets/voice/*.mp3', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;

type Where = Vec3 | 'teacher' | 'pa' | null; // null = in the player's own head or hands
interface Shot { in: GainNode; live: number; nodes: AudioNode[]; sources: Set<AudioScheduledSourceNode>; done: boolean }
interface Env { t?: number; a?: number; hold?: number; d: number; g: number; f: number; f2?: number; q?: number }

const MAX_SHOTS = 28;
/** rain through windows, ventilation hum, reverb send, by room */
const ROOM: Record<RoomId, { rain: number; hum: number; wet: number; floor: 'carpet' | 'tile' | 'wood' }> = {
  class104: { rain: 0.6, hum: 0.35, wet: 0.1, floor: 'tile' }, west: { rain: 0.16, hum: 0.6, wet: 0.3, floor: 'tile' },
  library: { rain: 0.24, hum: 0.3, wet: 0.04, floor: 'carpet' }, av: { rain: 0.4, hum: 0.9, wet: 0.07, floor: 'carpet' },
  cross: { rain: 0.1, hum: 0.6, wet: 0.3, floor: 'tile' }, east: { rain: 0.36, hum: 0.55, wet: 0.3, floor: 'tile' },
  science: { rain: 0.1, hum: 0.85, wet: 0.16, floor: 'tile' }, gym: { rain: 0.5, hum: 0.45, wet: 0.55, floor: 'wood' }, exit: { rain: 0.8, hum: 0.2, wet: 0.2, floor: 'tile' }
};

function decodeBase64(uri: string): ArrayBuffer {
  const s = atob(uri.slice(uri.indexOf(',') + 1)), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

export class AudioEngine {
  private ctx: BaseAudioContext | null = null;
  private master!: GainNode; private sfx!: GainNode; private wet!: GainNode; private amb!: GainNode;
  private white!: AudioBuffer;
  private paIn!: GainNode;
  private her!: { in: GainNode; low: BiquadFilterNode; pan: PannerNode };
  private beds: Record<string, GainNode> = {};
  private clips = new Map<string, AudioBuffer>();
  private shots = new Set<Shot>();
  private persistent = 0;
  private volume = 0.8; private paused = false; private suspendTimer = 0;
  private recent = new Map<string, number>();
  private heart = 0; private breath = 0; private mode: 'game' | 'title' | 'outro' = 'game';
  private motifTimer = 0; private motif: Shot | null = null; private calm = false;

  /** `make` is replaceable so tests can render offline. */
  constructor(private make: () => BaseAudioContext = () => new AudioContext({ latencyHint: 'interactive' })) {}

  async unlock(): Promise<boolean> {
    try {
      if (!this.ctx) { this.ctx = this.make(); this.build(this.ctx); void this.loadClips(this.ctx); }
      const c = this.ctx as AudioContext;
      if (c.resume && c.state !== 'running' && !this.paused) {
        await Promise.race([c.resume(), new Promise(r => setTimeout(r, 800))]);
      }
      return c.state === 'running';
    } catch { return false; }
  }
  /** Resolves when voices are decoded; individual failures leave that line to its caption. */
  async loadClips(c: BaseAudioContext) {
    await Promise.all(Object.entries(CLIPS).map(async ([path, uri]) => {
      try { this.clips.set(path.split('/').pop()!.replace('.mp3', ''), await c.decodeAudioData(decodeBase64(uri))); } catch { /* caption only */ }
    }));
  }
  setVolume(v: number) {
    this.volume = Math.min(1, Math.max(0, v));
    if (this.ctx) this.ramp(this.master.gain, this.volume ** 1.6 * 1.25, 0.05);
  }
  setPaused(b: boolean) {
    this.paused = b;
    const c = this.ctx as AudioContext | null;
    if (!c?.suspend) return;
    clearTimeout(this.suspendTimer);
    if (b) {
      this.ramp(this.master.gain, 0, 0.03); // fade first so the cut does not click
      this.suspendTimer = window.setTimeout(() => { if (this.paused) c.suspend().catch(() => {}); }, 150);
    } else c.resume().then(() => this.setVolume(this.volume), () => {});
  }
  stats() { let nodes = this.persistent; for (const s of this.shots) nodes += s.nodes.length; return { nodes }; }

  /** Stops every one-shot and silences the moving layers. Persistent nodes are reused, so restarts never grow the graph. */
  reset() {
    this.recent.clear(); this.heart = 0; this.breath = 0; this.calm = false;
    if (!this.ctx) return;
    for (const s of [...this.shots]) this.kill(s);
    for (const k of ['breath', 'chase', 'dread', 'ring']) this.ramp(this.beds[k].gain, 0, 0.03);
  }
  title(on: boolean) { this.scene(on ? 'title' : 'game'); }
  outro(on: boolean) { this.scene(on ? 'outro' : 'game'); }

  // ---------------------------------------------------------------- frame update
  update(state: State, l: { x: number; y: number; z: number; yaw: number; pitch: number }, occluded: boolean, dt: number) {
    const c = this.ctx; if (!c || this.paused) return;
    const t = c.currentTime, L = c.listener, cp = Math.cos(l.pitch);
    const fx = -Math.sin(l.yaw) * cp, fy = Math.sin(l.pitch), fz = -Math.cos(l.yaw) * cp;
    if (L.positionX) {
      const set = (p: AudioParam, v: number) => p.setTargetAtTime(v, t, 0.015);
      set(L.positionX, l.x); set(L.positionY, l.y); set(L.positionZ, l.z);
      set(L.forwardX, fx); set(L.forwardY, fy); set(L.forwardZ, fz);
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else { // Firefox
      const old = L as unknown as { setPosition(x: number, y: number, z: number): void; setOrientation(...n: number[]): void };
      old.setPosition(l.x, l.y, l.z); old.setOrientation(fx, fy, fz, 0, 1, 0);
    }
    if (this.mode !== 'game') return;

    const T = state.teacher, P = state.player, room = ROOM[P.room], dist = Math.hypot(T.pos.x - l.x, T.pos.z - l.z);
    const gone = T.mode === 'defeated' || T.mode === 'absent', alien = !gone && T.mode !== 'attendance' && state.facts.has('revealed');
    place(this.her.pan, { x: T.pos.x, y: 1.6, z: T.pos.z }, t);
    this.glide(this.her.low.frequency, occluded ? 900 : 15000, 0.12);
    this.glide(this.her.in.gain, occluded ? 0.75 : 1, 0.12);

    const box = P.hidden ? 0.45 : 1; // the cabinet muffles the room
    this.glide(this.wet.gain, room.wet * (P.hidden ? 0.4 : 1), 0.4);
    this.glide(this.beds.rain.gain, room.rain * 0.05 * box, 0.5);
    this.glide(this.beds.hum.gain, room.hum * 0.02 * box * (this.calm ? 0.25 : 1), 0.6);
    const near = Math.max(0, 1 - dist / 11);
    this.glide(this.beds.dread.gain, alien ? near ** 1.5 * 0.018 : 0, 0.5);
    this.glide(this.beds.chase.gain, alien && (T.mode === 'chase' || T.reach > 0) && state.phase === 'play' ? 0.02 + near * 0.032 : 0, T.mode === 'chase' ? 0.25 : 1.2);
    this.glide(this.beds.ring.gain, state.scan.phase === 'listen' ? 0.012 : 0, 0.1);

    // breath: in, out, pause, from her position; quicker while hunting
    this.breath += dt * (T.mode === 'chase' ? 0.62 : 0.27);
    const b = this.breath % 1, shape = b < 0.35 ? Math.sin(b / 0.35 * Math.PI) * 0.7 : b < 0.9 ? Math.sin((b - 0.35) / 0.55 * Math.PI) : 0;
    this.glide(this.beds.breath.gain, alien && T.mode !== 'stunned' ? shape * Math.max(0, 1 - dist / 8) * 0.2 : 0, 0.05);

    if (P.hidden && alien && dist < 9 && state.phase === 'play') {
      this.heart -= dt;
      if (this.heart <= 0) { this.heart = 0.62 + dist * 0.055; this.beat(0.1 + 0.2 * (1 - dist / 9)); }
    } else this.heart = Math.min(this.heart, 0.2);
  }

  // ---------------------------------------------------------------- events
  onEvent(e: GameEvent, state: State) {
    if (!this.ctx || this.paused) return;
    try { this.dispatch(e as EventBody, state); } catch { /* sound must never stop the game */ }
  }
  private dispatch(e: EventBody, state: State) {
    const p = state.player.pos;
    switch (e.type) {
      case 'line': this.line(e.line, e.at); break;
      case 'taps': this.taps(e.at); break;
      case 'introStep':
        if (e.step === 'fourthRow') for (let i = 0; i < 5; i++) this.key(i * 0.13 + 0.05, { x: 7, y: 2, z: 0.2 });
        if (e.step === 'shadow') this.unfold(false);
        if (e.step === 'turn') this.unfold(true);
        if (e.step === 'door') this.door({ x: 10, y: 1.2, z: 7 }, true);
        break;
      case 'chairFall': {
        const s = this.shot({ x: 3, y: 0.3, z: 6 });
        for (const [t, g] of [[0, 0.7], [0.11, 0.35], [0.19, 0.18]]) { this.noise(s, { t, d: 0.09, g, f: 900, q: 0.8 }); this.tone(s, { t, d: 0.16, g: g * 0.5, f: 310 }, 'triangle'); this.tone(s, { t, d: 0.22, g: g * 0.2, f: 1270 }); }
        break;
      }
      case 'friendsRun': {
        for (let i = 0; i < 9; i++) { const s = this.shot({ x: 6 + i * 0.6, y: 0, z: 7 }); this.noise(s, { t: i * 0.17 + Math.random() * 0.04, d: 0.06, g: 0.3, f: 700, q: 0.7 }); }
        break;
      }
      case 'friendsSealed': this.door({ x: 10, y: 1.2, z: 13.2 }, false); break;
      case 'fact':
        if (e.fact === 'powered') this.power();
        if (e.fact === 'hasEcho' || e.fact === 'hasPulse') this.pickup();
        if (e.fact === 'caseOpen') { const s = this.shot(T3.driver); this.noise(s, { a: 0.05, d: 0.7, g: 0.22, f: 2600, f2: 700, q: 0.6 }); this.tone(s, { t: 0.45, d: 0.12, g: 0.4, f: 180 }, 'triangle'); }
        if (e.fact === 'lockBroken') { this.door({ x: 14, y: 1.2, z: 19 }, true); this.door({ x: 12, y: 1.2, z: 24 }, true, 0.35); this.door({ x: 30, y: 1.2, z: 24 }, true, 0.6); }
        if (e.fact === 'defeated') this.collapse(state);
        break;
      case 'step':
        if (e.who === 'teacher') this.heel(ROOM[state.teacher.room].floor, e.gait === 'sprint'); else this.footstep(ROOM[state.player.room].floor, e.gait);
        break;
      case 'locker': {
        const s = this.shot(null);
        this.noise(s, { d: 0.03, g: 0.3, f: 3200, q: 2 }); this.tone(s, { d: 0.09, g: 0.12, f: 640, f2: 520 }, 'square');
        this.creak(s, 0.04, 0.32, e.action === 'enter' ? 210 : 260, 0.05);
        this.noise(s, { t: 0.36, d: 0.12, g: 0.4, f: 240, q: 0.7 }); this.noise(s, { t: 0.4, d: 0.03, g: 0.18, f: 2500, q: 2 });
        break;
      }
      case 'lockerHandle': case 'lockerEmpty': {
        const k = lockers[e.id].box, s = this.shot({ x: (k.x0 + k.x1) / 2, y: 1.2, z: (k.z0 + k.z1) / 2 });
        if (e.type === 'lockerHandle') for (const t of [0, 0.16, 0.28, 0.6, 0.7, 1.05, 1.13]) { this.noise(s, { t, d: 0.045, g: 0.5, f: 2100 + 500 * Math.random(), q: 3 }); this.tone(s, { t, d: 0.07, g: 0.16, f: 840 }, 'triangle'); }
        else { this.creak(s, 0, 0.6, 190, 0.09); this.noise(s, { t: 0.75, d: 0.18, g: 0.6, f: 300, q: 0.7 }); }
        break;
      }
      case 'bookFixed': { const s = this.shot('teacher'); this.noise(s, { a: 0.25, d: 0.35, g: 0.5, f: 1500, q: 0.8 }); this.noise(s, { t: 0.75, d: 0.07, g: 0.7, f: 420, q: 0.8 }); break; }
      case 'bell': {
        const s = this.shot({ x: p.x + 2, y: 3.2, z: p.z + 6 });
        for (let i = 0; i < 22; i++) for (const [f, g] of [[1180, 0.1], [2630, 0.06], [3910, 0.03]]) this.tone(s, { t: i * 0.07, d: i === 21 ? 1.4 : 0.16, g, f });
        break;
      }
      case 'noteOut': {
        const s = this.shot(e.at);
        for (const t of [0, 0.09, 0.17]) this.noise(s, { t, d: 0.04, g: 0.35, f: 1500, q: 1.5 });
        this.noise(s, { t: 0.3, a: 0.1, d: 0.25, g: 0.3, f: 4200, q: 0.6 });
        break;
      }
      case 'teacherMode':
        if (e.mode === 'chase') this.sting(0.8);
        if (e.mode === 'emerging') { const s = this.shot('teacher'); this.creak(s, 0.1, 2.6, 90, 0.3); for (const t of [0.4, 1.3, 2.2, 3]) this.knuckles(s, t, 6, 0.4); }
        if (e.mode === 'stunned') this.stun();
        break;
      case 'reach': { const s = this.shot('teacher'); this.noise(s, { a: 0.35, d: 0.2, g: 0.8, f: 500, f2: 2600, q: 1.2 }); this.knuckles(s, 0.05, 7, 0.6); break; }
      case 'captured': {
        const s = this.shot(null);
        this.noise(s, { a: 0.02, d: 0.5, g: 0.55, f: 1800, f2: 120, q: 0.7 }); this.tone(s, { d: 1.6, g: 0.5, f: 78, f2: 34 });
        for (const f of [311, 330, 466]) this.tone(s, { a: 0.01, d: 0.7, g: 0.06, f, f2: f * 0.7 }, 'sawtooth');
        break;
      }
      case 'recorder': {
        const s = this.shot(T3.recorder);
        this.noise(s, { d: 0.04, g: 0.7, f: 1200, q: 1 }); this.tone(s, { d: 0.09, g: 0.4, f: 170 }, 'triangle');
        this.noise(s, { t: 0.15, a: 0.3, hold: 1.6, d: 0.4, g: 0.1, f: 5200, q: 0.5 }); this.tone(s, { t: 0.15, a: 0.5, hold: 1.3, d: 0.4, g: 0.05, f: 61, f2: 92 }, 'sawtooth');
        this.line('recorderHere', T3.recorder, 0.9);
        break;
      }
      case 'scan': {
        const s = this.shot('pa');
        this.noise(s, { d: 0.025, g: 1, f: 1600, q: 0.8 }); this.tone(s, { d: 0.05, g: 0.5, f: 420 }, 'square');
        if (e.phase === 'warning') { this.noise(s, { t: 0.05, a: 0.1, hold: 1.4, d: 0.5, g: 0.13, f: 2200, q: 0.4 }); this.line('scanSam', undefined, 0.35); }
        if (e.phase === 'listen') this.tone(s, { t: 0.05, a: 0.02, d: 0.5, g: 0.35, f: 880 });
        if (e.phase === 'end') this.tone(s, { t: 0.05, a: 0.02, d: 0.35, g: 0.25, f: 587 });
        break;
      }
      case 'scanClue': { const s = this.shot('pa'); for (const [t, f] of [[0, 660], [0.14, 699], [0.28, 660]]) this.tone(s, { t, a: 0.01, d: 0.16, g: 0.4, f }, 'triangle'); this.sting(0.35); break; }
      case 'echo': {
        const s = this.shot(null);
        this.tone(s, { d: 0.16, g: 0.3, f: 190, f2: 520 }, 'triangle'); this.noise(s, { a: 0.02, d: 0.22, g: 0.16, f: 900, f2: 3000, q: 2 });
        for (const f of [523, 784.5, 1181]) this.tone(s, { t: 0.02, d: 0.9, g: 0.045, f });
        if (e.hit !== 'none' && e.hit !== 'alien') {
          const r = this.shot(e.to);
          for (const [f, g] of [[415, 0.3], [1107, 0.2], [2181, 0.12], [3390, 0.05]]) this.tone(r, { t: 0.06, d: 2.4, g, f: f * (1 + Math.random() * 0.004) });
          this.line('echoHere', e.to, 0.1);
        }
        break;
      }
      case 'pulse': {
        const s = this.shot(null);
        this.tone(s, { d: 0.24, g: 0.45, f: 880, f2: 70 }, 'triangle'); this.tone(s, { d: 0.2, g: 0.45, f: 120, f2: 42 }); this.noise(s, { d: 0.09, g: 0.3, f: 3500, f2: 800, q: 0.7 });
        if (e.hit === 'closed' || e.hit === 'immune') { const r = this.shot(e.to); this.tone(r, { t: 0.05, d: 0.12, g: 0.8, f: 520, f2: 480 }, 'triangle'); this.noise(r, { t: 0.05, d: 0.05, g: 0.6, f: 1100, q: 4 }); if (e.hit === 'immune') this.tone(r, { t: 0.06, d: 0.6, g: 0.25, f: 1760, f2: 2400 }); }
        else if (e.hit === 'surface') { const r = this.shot(e.to); this.noise(r, { t: 0.05, d: 0.16, g: 0.5, f: 700, q: 0.7 }); }
        else if (e.hit === 'lock') this.shatter(e.to, 1);
        break;
      }
      case 'emptyClick': { const s = this.shot(null); this.noise(s, { d: 0.02, g: 0.2, f: 2400, q: 2 }); this.tone(s, { t: 0.03, d: 0.07, g: 0.14, f: e.weapon === 'echo' ? 300 : 210 }, 'square'); break; }
      case 'anchorOpen': case 'anchorClose': {
        const up = e.type === 'anchorOpen', s = this.shot(anchorPos[e.id], 2.2);
        for (let i = 0; i < 5; i++) { this.noise(s, { t: i * 0.09, d: 0.06, g: 0.5, f: 700 + (up ? i : 4 - i) * 260, q: 2.5 }); this.tone(s, { t: i * 0.09, d: 0.14, g: 0.2, f: 260 * 2 ** ((up ? i : 4 - i) * 2 / 12) }, 'triangle'); }
        this.tone(s, { t: 0.4, a: 0.1, d: up ? 1.4 : 0.4, g: 0.3, f: up ? 392 : 196 });
        break;
      }
      case 'anchorBreak': {
        const a = anchorPos[e.id]; this.shatter(a, 1.5);
        const s = this.shot(null, 0.5); this.tone(s, { d: 1.8, g: 0.6, f: 92, f2: 28 }); this.noise(s, { t: 0.25, d: 0.16, g: 0.4, f: 200, q: 0.7 }); // a bank of lights dying
        const h = this.shot('teacher'); this.cry(h, 0.35, 1.3, 0.35);
        break;
      }
      case 'flashlight': { const s = this.shot(null); this.noise(s, { d: 0.02, g: 0.16, f: e.on ? 2600 : 1900, q: 2 }); break; }
      case 'friendWindow': { const w = e.who === 'kit' ? { x: 32, y: 1.7, z: 0 } : { x: 32, y: 1.7, z: 21.5 }, s = this.shot(w); for (const t of [0, 0.2]) { this.noise(s, { t, d: 0.05, g: 0.6, f: 1300, q: 2 }); this.tone(s, { t, d: 0.12, g: 0.2, f: 820 }); } break; }
      case 'restored': this.reset(); this.calm = state.facts.has('defeated'); break;
      case 'checkpoint': break;
    }
  }
  ui(kind: 'click' | 'type' | 'open') {
    if (!this.ctx || this.paused) return;
    if (kind === 'type') return this.key(0, null);
    const s = this.shot(null); if (kind === 'click') { this.noise(s, { d: 0.025, g: 0.16, f: 1500, q: 1.2 }); this.tone(s, { d: 0.05, g: 0.08, f: 240 }, 'triangle'); }
    else { this.noise(s, { a: 0.08, d: 0.16, g: 0.12, f: 3600, q: 0.6 }); this.noise(s, { t: 0.16, d: 0.05, g: 0.1, f: 2200, q: 0.8 }); } // paper
  }

  // ---------------------------------------------------------------- composite sounds
  /** Speaks a line once even if both a gameplay event and an explicit line event ask for it. */
  private line(key: string, at?: Vec3, delay = 0) {
    const L = LINES[key], buf = L && this.clips.get(L.clip ?? key), c = this.ctx!;
    if (!buf) return;
    if (c.currentTime - (this.recent.get(key) ?? -9) < 1.6) return;
    this.recent.set(key, c.currentTime);
    if (L.who === 'pa') { this.clip(this.shot('pa'), buf, delay, 1.5); return; }
    if (key === 'imitation') { // Sam's own clip, from her body, with something else speaking just behind it
      const s = this.shot('teacher');
      this.clip(s, buf, delay, 1.9); this.clip(s, buf, delay + 0.055, 0.9, 0.93); this.clip(s, buf, delay + 0.13, 0.7, 0.8); this.clip(s, buf, delay + 0.34, 0.35, 0.62);
      this.tone(s, { t: delay + 0.2, a: 0.3, d: 1.2, g: 0.06, f: 233, f2: 220 }); return;
    }
    if (L.who === 'vale') { this.clip(this.shot('teacher'), buf, delay, 1.6); return; }
    this.clip(this.shot(L.label === 'You' ? null : at ?? null), buf, delay, at ? 2.2 : 1);
    if (key === 'echoHere') this.clip(this.shot(at ?? null), buf, delay + 0.16, 0.9, 0.97);
  }
  private taps(at: Vec3) {
    const s = this.shot(at);
    for (const t of [0, 0.22, 0.95, 1.17]) { this.noise(s, { t, d: 0.035, g: 0.9, f: 950, q: 1.6 }); this.tone(s, { t, d: 0.08, g: 0.55, f: 345, f2: 300 }, 'triangle'); }
  }
  private footstep(floor: string, gait: string) {
    if (this.shots.size > MAX_SHOTS * 0.7) return;
    const g = gait === 'crouch' ? 0.07 : gait === 'walk' ? 0.22 : 0.42, s = this.shot(null), r = 0.9 + Math.random() * 0.2;
    if (floor === 'carpet') this.noise(s, { a: 0.008, d: 0.09, g: g * 1.3, f: 260 * r, q: 0.6 });
    else {
      this.noise(s, { d: 0.045, g, f: (floor === 'wood' ? 620 : 1050) * r, q: 0.9 }); this.tone(s, { d: floor === 'wood' ? 0.13 : 0.07, g: g * 0.8, f: (floor === 'wood' ? 115 : 160) * r, f2: 80 });
      if (floor === 'wood' && gait === 'sprint' && Math.random() < 0.25) this.tone(s, { t: 0.05, a: 0.01, d: 0.07, g: 0.03, f: 2100 * r, f2: 2500 }); // sneaker squeak
    }
    this.noise(s, { t: 0.07, a: 0.03, d: 0.1, g: g * 0.2, f: 3800, q: 0.5 }); // cloth
  }
  /** Heel, then toe: slower and harder than any student's shoe. */
  private heel(floor: string, fast: boolean) {
    const s = this.shot('teacher'), k = floor === 'carpet' ? 0.5 : 1, r = 0.96 + Math.random() * 0.08, g = fast ? 1.2 : 1;
    this.noise(s, { d: 0.022, g: 1.5 * k * g, f: 2300 * r, q: 1.6 }); this.tone(s, { d: 0.05, g: 0.6 * k * g, f: 1240 * r, f2: 1100 }, 'triangle');
    this.tone(s, { d: 0.11, g: 0.8 * g, f: 175 * r, f2: 90 });
    this.noise(s, { t: fast ? 0.055 : 0.1, d: 0.035, g: 0.5 * k, f: 1300 * r, q: 1.2 });
    this.noise(s, { t: 0.12, a: 0.06, d: 0.18, g: 0.12, f: 2900, q: 0.5 }); // coat
  }
  private key(t: number, at: Where) { const s = this.shot(at), g = at ? 0.8 : 0.16; this.noise(s, { t, d: 0.02, g, f: 2700 + Math.random() * 700, q: 1.5 }); this.tone(s, { t: t + 0.01, d: 0.05, g: g * 0.5, f: 330 }, 'triangle'); }
  private creak(s: Shot, t: number, d: number, f: number, g: number) {
    const n = Math.max(6, Math.round(d * 34)); // stick-slip: a train of tiny knocks with drifting pitch
    for (let i = 0; i < n && i < 48; i++) { const u = i / n; this.tone(s, { t: t + u * d + Math.random() * 0.01, d: 0.035, g: g * Math.sin(Math.PI * u) + 0.002, f: f * (2 + Math.sin(u * 5) * 0.5) }, 'sawtooth'); }
  }
  private knuckles(s: Shot, t: number, n: number, g: number) { for (let i = 0; i < n; i++) this.noise(s, { t: t + i * 0.045 + Math.random() * 0.03, d: 0.014, g: g * (0.5 + Math.random()), f: 900 + Math.random() * 1500, q: 5 }); }
  private door(at: Vec3, open: boolean, t = 0) {
    const s = this.shot(at);
    this.noise(s, { t, d: 0.04, g: 0.9, f: 1700, q: 1.5 }); this.tone(s, { t, d: 0.12, g: 0.5, f: 240, f2: 180 }, 'triangle');
    if (open) this.creak(s, t + 0.08, 0.5, 130, 0.12);
    this.noise(s, { t: t + (open ? 0.6 : 0.22), d: 0.25, g: 1, f: 190, q: 0.7 }); this.tone(s, { t: t + (open ? 0.6 : 0.22), d: 0.3, g: 0.8, f: 86, f2: 55 });
  }
  /** full=false: the shadow moves. full=true: she turns. */
  private unfold(full: boolean) {
    const s = this.shot('teacher'); this.creak(s, 0, full ? 1.2 : 1.8, full ? 70 : 105, 0.3); for (const t of full ? [0, 0.3, 0.55, 0.9] : [0.2, 0.9, 1.5]) this.knuckles(s, t, full ? 9 : 5, full ? 0.9 : 0.5);
    const b = this.shot(null); this.tone(b, { a: full ? 0.7 : 1.4, d: full ? 2 : 1, g: full ? 0.3 : 0.12, f: 41, f2: 55 });
    if (full) { for (const [f, f2] of [[196, 392], [208, 415], [293, 554], [311, 622]]) this.tone(b, { t: 0.1, a: 0.8, d: 1.3, g: 0.045, f, f2 }, 'sawtooth'); this.tone(b, { t: 0.9, d: 1.6, g: 0.5, f: 88, f2: 30 }); this.cry(s, 0.75, 1.1, 0.5); }
  }
  /** Her voice without words: two beating partials sliding apart. */
  private cry(s: Shot, t: number, d: number, g: number) { for (const [f, f2] of [[620, 410], [655, 380], [1240, 990]]) this.tone(s, { t, a: 0.08, d, g: g * 0.5, f, f2 }, 'triangle'); this.noise(s, { t, a: 0.1, d, g: g * 0.6, f: 1700, f2: 600, q: 3 }); }
  private sting(k: number) {
    if (!this.once('sting', 4)) return;
    const s = this.shot(null, k); this.tone(s, { d: 1.1, g: 0.42, f: 73, f2: 36 }); for (const f of [277, 294, 415]) this.tone(s, { a: 0.03, d: 0.9, g: 0.05, f, f2: f * 1.03 }, 'sawtooth'); this.noise(s, { a: 0.01, d: 0.25, g: 0.14, f: 1200, q: 0.8 });
  }
  private beat(g: number) { const s = this.shot(null); for (const [t, k] of [[0, 1], [0.2, 0.65]]) this.tone(s, { t, a: 0.012, d: 0.16, g: g * k, f: 68, f2: 42 }); }
  private stun() { const s = this.shot('teacher'); this.cry(s, 0, 1.5, 0.7); this.tone(s, { d: 2.3, g: 0.35, f: 1500, f2: 90 }); for (let i = 0; i < 9; i++) this.noise(s, { t: 0.1 + Math.random() * 2, d: 0.03, g: 0.4, f: 4200, q: 2 }); }
  private shatter(at: Vec3, k: number) {
    const s = this.shot(at, k); this.noise(s, { t: 0.03, d: 0.35, g: 0.8, f: 2600, f2: 900, q: 0.5 }); this.tone(s, { t: 0.03, d: 0.5, g: 0.6, f: 160, f2: 45 });
    for (let i = 0; i < 12; i++) this.tone(s, { t: 0.05 + Math.random() * 0.7, d: 0.25, g: 0.13, f: 1500 + Math.random() * 3800 });
  }
  private power() {
    const s = this.shot(null); this.noise(s, { d: 0.06, g: 0.5, f: 800, q: 0.8 }); this.tone(s, { d: 0.3, g: 0.45, f: 98, f2: 60 });
    this.tone(s, { t: 0.15, a: 1.5, d: 1.6, g: 0.05, f: 30, f2: 120 }, 'sawtooth');
    for (const t of [0.9, 1.15, 1.5]) this.noise(s, { t, d: 0.05, g: 0.16, f: 3000, q: 3 }); // tubes striking along the hall
  }
  private pickup() { const s = this.shot(null); this.noise(s, { d: 0.05, g: 0.2, f: 1400, q: 1.4 }); for (const [t, f] of [[0.05, 392], [0.17, 587], [0.29, 554]]) this.tone(s, { t, a: 0.02, d: 0.9, g: 0.12, f }); }
  private collapse(state: State) {
    this.calm = true;
    const pos = state.teacher.pos, s = this.shot({ x: pos.x, y: 1, z: pos.z });
    this.cry(s, 0, 2.4, 0.9); this.creak(s, 0.2, 1.4, 60, 0.3); this.knuckles(s, 0.8, 18, 0.8);
    this.noise(s, { t: 2.1, a: 0.04, d: 0.4, g: 0.9, f: 320, q: 0.6 }); // the empty coat landing
    const b = this.shot(null); this.tone(b, { d: 3, g: 0.45, f: 110, f2: 24 });
    for (const [t, f] of [[3.2, 392], [3.5, 587], [3.8, 740]]) this.tone(b, { t, a: 0.05, d: 2.2, g: 0.09, f });
  }

  // ---------------------------------------------------------------- title and outro
  private scene(mode: 'game' | 'title' | 'outro') {
    this.mode = mode; clearTimeout(this.motifTimer); if (!this.ctx) return;
    if (this.motif) this.kill(this.motif);
    if (mode === 'game') { this.ramp(this.beds.night.gain, 0, 0.6); return; }
    for (const k of ['breath', 'chase', 'ring', 'dread']) this.ramp(this.beds[k].gain, 0, 0.4);
    this.ramp(this.beds.rain.gain, mode === 'title' ? 0.035 : 0.022, 0.8); this.ramp(this.beds.hum.gain, mode === 'title' ? 0.008 : 0, 0.8);
    this.ramp(this.beds.night.gain, mode === 'outro' ? 0.02 : 0, 1.5); this.ramp(this.wet.gain, 0.5, 0.5);
    this.phrase();
  }
  /** Three voices answer; then a fourth, a semitone out. The outro lets the three resolve first. */
  private phrase() {
    if (!this.ctx || this.mode === 'game') return;
    if (!this.paused && (this.ctx as AudioContext).state === 'running') {
      const s = this.motif = this.shot(null), win = this.mode === 'outro';
      const bell = (t: number, f: number, g: number) => { this.tone(s, { t, a: 0.006, d: 3.4, g, f }); this.tone(s, { t, a: 0.004, d: 1.3, g: g * 0.3, f: f * 2.01 }); this.tone(s, { t, d: 0.25, g: g * 0.14, f: f * 5.4 }); };
      const roll = win ? [[0, 293.7], [0.28, 293.7], [1.5, 440], [1.78, 440], [3, 370], [3.28, 370], [5, 587.3]] : [[0, 293.7], [0.28, 293.7], [1.7, 349.2], [1.98, 349.2], [3.4, 440], [3.68, 440]];
      for (const [t, f] of roll) bell(t + 0.3, f, 0.085);
      bell(win ? 9 : 7, win ? 622.3 : 415.3, win ? 0.03 : 0.045);
      for (const f of win ? [73.4, 110, 185] : [73.4, 73.9]) this.tone(s, { t: 0.2, a: 3, hold: 2.5, d: 5, g: 0.05, f });
    }
    this.motifTimer = window.setTimeout(() => this.phrase(), this.mode === 'outro' ? 15000 : 17000);
  }

  // ---------------------------------------------------------------- graph
  private build(c: BaseAudioContext) {
    const n = <N extends AudioNode>(x: N) => { this.persistent++; return x; };
    const gain = (v: number) => { const g = n(c.createGain()); g.gain.value = v; return g; };
    const filt = (type: BiquadFilterType, f: number, q = 0.7) => { const b = n(c.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const limit = n(c.createDynamicsCompressor()); limit.threshold.value = -10; limit.knee.value = 6; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.16;
    const clip = n(c.createWaveShaper()), curve = new Float32Array(1025); // catches what the compressor's attack lets through
    for (let i = 0; i < 1025; i++) { const x = i / 512 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25)); }
    clip.curve = curve;
    this.master = gain(0); this.master.connect(limit).connect(clip).connect(c.destination);
    this.master.gain.value = this.volume ** 1.6 * 1.25;
    this.sfx = gain(1); this.sfx.connect(this.master); this.amb = gain(1); this.amb.connect(this.master);

    const sr = c.sampleRate; this.white = c.createBuffer(1, sr * 3, sr);
    const w = this.white.getChannelData(0); for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, Math.round(sr * 1.7), sr); // painted block corridors
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < d.length; i++) { const u = i / d.length; lp += (Math.random() * 2 - 1 - lp) * (0.55 - 0.4 * u); d[i] = lp * (1 - u) ** 3.2; } }
    const verb = n(c.createConvolver()); verb.buffer = ir; this.wet = gain(0.2); this.sfx.connect(verb).connect(this.wet).connect(this.master);

    const loop = (rate = 1) => { const s = n(c.createBufferSource()); s.buffer = this.white; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * 2.5); return s; };
    const osc = (type: OscillatorType, f: number) => { const o = n(c.createOscillator()); o.type = type; o.frequency.value = f; o.start(); return o; };
    const lfo = (f: number, depth: number, to: AudioParam) => { const g = gain(depth); osc('sine', f).connect(g).connect(to); };
    const bed = (k: string, to: AudioNode = this.amb) => { const g = gain(0); g.connect(to); return this.beds[k] = g; };

    const rain = bed('rain'); loop(0.9).connect(filt('bandpass', 1500, 0.35)).connect(rain); const wash = gain(0.7); loop(0.4).connect(filt('lowpass', 420)).connect(wash).connect(rain); lfo(0.07, 0.25, wash.gain);
    const hum = bed('hum'); osc('sine', 120).connect(hum); const h2 = gain(0.35); osc('triangle', 60.3).connect(h2).connect(hum); const air = gain(1.6); loop(0.5).connect(filt('lowpass', 240)).connect(air).connect(hum);
    const dread = bed('dread'); for (const f of [46.2, 48.9, 69.6]) osc('sine', f).connect(dread); const dn = gain(1.2); loop(0.3).connect(filt('bandpass', 180, 2)).connect(dn).connect(dread); lfo(0.19, 0.6, dn.gain);
    const chase = bed('chase'), throb = gain(0.55); throb.connect(filt('lowpass', 420, 1)).connect(chase); for (const f of [55, 55.7, 58.3, 82.6]) osc('sawtooth', f).connect(throb); lfo(5.2, 0.45, throb.gain);
    const ring = bed('ring'); osc('sine', 3150).connect(ring); osc('sine', 3157).connect(ring);
    const night = bed('night'); loop(0.25).connect(filt('lowpass', 300)).connect(night); const cr = gain(0.1); osc('triangle', 4150).connect(cr).connect(night); lfo(13, 0.1, cr.gain);

    const pan = n(c.createPanner()); setup(pan, 'HRTF'); const low = filt('lowpass', 15000), hin = gain(1);
    hin.connect(low).connect(pan).connect(this.sfx); this.her = { in: hin, low, pan };
    const breath = bed('breath', hin); loop(0.7).connect(filt('bandpass', 620, 2.4)).connect(breath); const wet = gain(0.4); loop(1).connect(filt('bandpass', 1720, 4)).connect(wet).connect(breath);

    this.paIn = gain(0.75); const shape = n(c.createWaveShaper()), k = new Float32Array(257); for (let i = 0; i < 257; i++) k[i] = Math.tanh((i / 128 - 1) * 2.6) / 1.4; shape.curve = k;
    const paOut = gain(0.5); this.paIn.connect(filt('highpass', 480)).connect(filt('peaking', 1500, 1.4)).connect(shape).connect(filt('lowpass', 2900)).connect(paOut).connect(this.sfx);
  }

  private once(key: string, gap: number) { const t = this.ctx!.currentTime; if (t - (this.recent.get(key) ?? -99) < gap) return false; this.recent.set(key, t); return true; }
  private ramp(p: AudioParam, v: number, s: number) { const t = this.ctx!.currentTime; p.cancelScheduledValues(t); p.setTargetAtTime(v, t, s); }
  private glide(p: AudioParam, v: number, s: number) { p.setTargetAtTime(v, this.ctx!.currentTime, s); }

  private shot(where: Where, level = 1): Shot {
    const c = this.ctx!;
    if (this.shots.size >= MAX_SHOTS) { const first = this.shots.values().next().value; if (first) this.kill(first); }
    const g = c.createGain(); g.gain.value = level;
    const s: Shot = { in: g, live: 0, nodes: [g], sources: new Set(), done: false };
    if (where === 'teacher') g.connect(this.her.in); else if (where === 'pa') g.connect(this.paIn); else if (where) {
      const p = c.createPanner(); setup(p, 'equalpower'); place(p, where, c.currentTime, true); g.connect(p).connect(this.sfx); s.nodes.push(p);
    } else g.connect(this.sfx);
    this.shots.add(s); return s;
  }
  private kill(s: Shot) {
    if (s.done) return; s.done = true; this.shots.delete(s);
    for (const x of s.sources) { x.onended = null; try { x.stop(); } catch { /* not started */ } }
    for (const x of s.nodes) x.disconnect();
  }
  private run(s: Shot, src: AudioScheduledSourceNode, extra: AudioNode[], start: number, stop?: number, offset?: number) {
    s.live++; s.sources.add(src); s.nodes.push(src, ...extra);
    if (offset !== undefined) (src as AudioBufferSourceNode).start(start, offset); else src.start(start);
    if (stop !== undefined) src.stop(stop);
    src.onended = () => { s.sources.delete(src); if (--s.live <= 0) this.kill(s); };
  }
  private env(o: Env): { g: GainNode; t0: number; end: number } {
    const c = this.ctx!, g = c.createGain(), t0 = c.currentTime + 0.005 + (o.t ?? 0), a = o.a ?? 0.002, h = o.hold ?? 0;
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(o.g, t0 + a); if (h) g.gain.setValueAtTime(o.g, t0 + a + h);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + h + o.d);
    return { g, t0, end: t0 + a + h + o.d + 0.01 };
  }
  private tone(s: Shot, o: Env, type: OscillatorType = 'sine') {
    const { g, t0, end } = this.env(o), x = this.ctx!.createOscillator(); x.type = type;
    x.frequency.setValueAtTime(o.f, t0); if (o.f2) x.frequency.exponentialRampToValueAtTime(o.f2, end);
    x.connect(g).connect(s.in); this.run(s, x, [g], t0, end);
  }
  private noise(s: Shot, o: Env) {
    const c = this.ctx!, { g, t0, end } = this.env(o), x = c.createBufferSource(), b = c.createBiquadFilter();
    x.buffer = this.white; x.loop = true; b.type = 'bandpass'; b.Q.value = o.q ?? 1;
    b.frequency.setValueAtTime(o.f, t0); if (o.f2) b.frequency.exponentialRampToValueAtTime(o.f2, end);
    x.connect(b).connect(g).connect(s.in); this.run(s, x, [b, g], t0, end, Math.random() * 2.5);
  }
  private clip(s: Shot, buf: AudioBuffer, delay: number, g: number, rate = 1) {
    const c = this.ctx!, x = c.createBufferSource(), v = c.createGain(); x.buffer = buf; x.playbackRate.value = rate; v.gain.value = g;
    x.connect(v).connect(s.in); this.run(s, x, [v], c.currentTime + 0.005 + delay);
  }
}

function setup(p: PannerNode, model: PanningModelType) { p.panningModel = model; p.distanceModel = 'inverse'; p.refDistance = 1.6; p.rolloffFactor = 1.15; p.maxDistance = 60; }
function place(p: PannerNode, v: Vec3, t: number, now = false) {
  if (!p.positionX) { (p as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(v.x, v.y, v.z); return; }
  if (now) { p.positionX.value = v.x; p.positionY.value = v.y; p.positionZ.value = v.z; }
  else { p.positionX.setTargetAtTime(v.x, t, 0.02); p.positionY.setTargetAtTime(v.y, t, 0.02); p.positionZ.setTargetAtTime(v.z, t, 0.02); }
}
