/** Half-metre walkable grid, A* and radius-aware path smoothing. */
import { roomAt, solidsFor, type Box } from './level.ts';
import { T } from '../content/tuning.ts';
import type { Fact, RoomId, Vec2 } from '../game/types.ts';

const S = 0.5, W = 72, H = 88, N = W * H;
const cx = (i: number) => (i % W + 0.5) * S, cz = (i: number) => (Math.floor(i / W) + 0.5) * S;
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

export class NavGrid {
  readonly walk = new Uint8Array(N);
  private g = new Float32Array(N); private from = new Int32Array(N); private mark = new Int32Array(N); private run = 0;
  private boxes: Box[]; readonly r: number;
  constructor(solids: readonly Box[], r: number) {
    this.r = r;
    this.boxes = solids.filter(b => b.y0 < 1.9);
    for (let i = 0; i < N; i++) {
      const x = cx(i), z = cz(i);
      this.walk[i] = roomAt({ x, z }) && !this.boxes.some(b => {
        const dx = x - Math.max(b.x0, Math.min(x, b.x1)), dz = z - Math.max(b.z0, Math.min(z, b.z1));
        return dx * dx + dz * dz < r * r;
      }) ? 1 : 0;
    }
  }
  cell(p: Vec2) { return Math.max(0, Math.min(W - 1, Math.floor(p.x / S))) + W * Math.max(0, Math.min(H - 1, Math.floor(p.z / S))); }
  /** Swept-circle line test (box corners treated as square, so slightly strict). */
  lineClear(a: Vec2, b: Vec2, r = this.r): boolean {
    const dx = b.x - a.x, dz = b.z - a.z;
    for (const k of this.boxes) {
      let t0 = 0, t1 = 1, ok = true;
      for (const [o, d, lo, hi] of [[a.x, dx, k.x0 - r, k.x1 + r], [a.z, dz, k.z0 - r, k.z1 + r]]) {
        if (Math.abs(d) < 1e-9) { if (o <= lo || o >= hi) { ok = false; break; } continue; }
        const p = (lo - o) / d, q = (hi - o) / d;
        t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
        if (t0 >= t1) { ok = false; break; }
      }
      if (ok) return false;
    }
    return true;
  }
  /** Closest walkable cell, preferring one that can be reached in a straight line. */
  nearest(p: Vec2): number {
    const c = this.cell(p), x = c % W, z = Math.floor(c / W);
    let best = -1, score = Infinity;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      if (x + dx < 0 || x + dx >= W || z + dz < 0 || z + dz >= H) continue;
      const i = x + dx + W * (z + dz);
      if (!this.walk[i]) continue;
      const q = { x: cx(i), z: cz(i) }, d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d >= score) continue;
      const s = d + (this.lineClear(p, q, 0.02) ? 0 : 5);
      if (s < score) { score = s; best = i; }
    }
    return best;
  }
  private search(a: number, b: number, max: number): boolean {
    const run = ++this.run, { g, from, mark, walk } = this;
    const bx = b % W, bz = Math.floor(b / W);
    const h = (i: number) => { const x = Math.abs(i % W - bx), z = Math.abs(Math.floor(i / W) - bz); return Math.max(x, z) + 0.41421 * Math.min(x, z); };
    const heap: number[] = [], key: number[] = [];
    const push = (i: number, k: number) => {
      let c = heap.length; heap.push(i); key.push(k);
      while (c) { const p = (c - 1) >> 1; if (key[p] <= k) break; heap[c] = heap[p]; key[c] = key[p]; c = p; }
      heap[c] = i; key[c] = k;
    };
    const pop = () => {
      const top = heap[0], i = heap.pop()!, k = key.pop()!, n = heap.length;
      if (n) {
        let c = 0;
        for (;;) { let m = 2 * c + 1; if (m >= n) break; if (m + 1 < n && key[m + 1] < key[m]) m++; if (key[m] >= k) break; heap[c] = heap[m]; key[c] = key[m]; c = m; }
        heap[c] = i; key[c] = k;
      }
      return top;
    };
    mark[a] = run; g[a] = 0; from[a] = -1; push(a, h(a));
    while (heap.length) {
      const k = key[0], i = pop();
      if (i === b) return true;
      if (k * S > max) return false;
      if (k > g[i] + h(i) + 1e-3) continue;
      const x = i % W, z = Math.floor(i / W);
      for (const [dx, dz, w] of DIRS) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
        const j = nx + W * nz;
        if (!walk[j] || (dx && dz && !(walk[x + dx + W * z] && walk[x + W * nz]))) continue;
        const c = g[i] + w;
        if (mark[j] === run && g[j] <= c + 1e-6) continue;
        mark[j] = run; g[j] = c; from[j] = i; push(j, c + h(j));
      }
    }
    return false;
  }
  /** Waypoints after `a`, or null when unreachable. The last point is `b` itself if it is standable, else the closest cell. */
  path(a: Vec2, b: Vec2, max = Infinity): Vec2[] | null {
    if (this.lineClear(a, b)) return Math.hypot(a.x - b.x, a.z - b.z) <= max ? [{ ...b }] : null;
    const i = this.nearest(a), j = this.nearest(b);
    if (i < 0 || j < 0 || !this.search(i, j, max)) return null;
    const raw: Vec2[] = [];
    for (let k = j; k !== -1; k = this.from[k]) raw.unshift({ x: cx(k), z: cz(k) });
    if (this.lineClear(raw[raw.length - 1], b)) raw.push({ ...b });
    const out: Vec2[] = [];
    let p = a;
    for (let k = 0; k < raw.length;) {
      let m = Math.min(raw.length - 1, k + 40);
      while (m > k && !this.lineClear(p, raw[m])) m--;
      out.push(raw[m]); p = raw[m]; k = m + 1;
    }
    return out;
  }
  /** Walking distance along open paths, or Infinity beyond `max`. */
  distance(a: Vec2, b: Vec2, max = Infinity): number {
    if (Math.hypot(a.x - b.x, a.z - b.z) > max) return Infinity;
    const p = this.path(a, b, max);
    if (!p) return Infinity;
    let d = 0, q = a;
    for (const w of p) { d += Math.hypot(w.x - q.x, w.z - q.z); q = w; }
    return d <= max ? d : Infinity;
  }
  /** Rooms reachable from a point. */
  flood(a: Vec2): Set<RoomId> {
    const seen = new Uint8Array(N), out = new Set<RoomId>(), start = this.nearest(a), q = [start];
    if (start < 0) return out;
    seen[start] = 1;
    while (q.length) {
      const i = q.pop()!, x = i % W, z = Math.floor(i / W);
      out.add(roomAt({ x: cx(i), z: cz(i) })!);
      for (const [dx, dz] of DIRS.slice(0, 4)) {
        const nx = x + dx, nz = z + dz, j = nx + W * nz;
        if (nx >= 0 && nz >= 0 && nx < W && nz < H && this.walk[j] && !seen[j]) { seen[j] = 1; q.push(j); }
      }
    }
    return out;
  }
}

export interface World { solids: Box[]; teacher: NavGrid; player: NavGrid }
export function buildWorld(facts: ReadonlySet<Fact>): World {
  const solids = solidsFor(facts);
  return { solids, teacher: new NavGrid(solids, T.teacher.radius + 0.02), player: new NavGrid(solids, T.player.radius + 0.02) };
}
