/** Geometry batching and per-vertex light baking for the static school. */
import * as THREE from 'three';
import { rooms, type Box, type Room } from '../world/level.ts';
import type { AnchorId, Fact, RoomId } from '../game/types.ts';

export type RGB = [number, number, number];
export interface LightCtx { facts: ReadonlySet<Fact>; broken: ReadonlySet<AnchorId> }
export interface BakeLight {
  p: RGB; c: RGB; i: number; r: number;
  on?: (c: LightCtx) => boolean;
  /** Parallel light through a set of windows: points are lit if the ray towards `dir` crosses one of the holes. */
  sun?: { dir: RGB; plane: number; holes: [number, number, number, number][] }; // holes: z0,y0,z1,y1 on x=plane
  rooms?: RoomId[];
}
export type Emitter = (c: LightCtx) => RGB;
export interface Opt { color?: THREE.ColorRepresentation; seg?: number; emit?: number; uv?: UV; tile?: number; faces?: string; jitter?: number }
export type UV = [number, number, number, number];

const col = new THREE.Color(), v3 = new THREE.Vector3(), n3 = new THREE.Vector3(), nm = new THREE.Matrix3();

/** One future mesh. */
export class Part {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; emit: number[] = []; idx: number[] = [];
  mesh!: THREE.Mesh; bakeAttr!: THREE.BufferAttribute;
  /** xyz: world direction most of the baked light comes from, length 0..1 = how one-sided it is. w: openness, or -1 on emissive vertices. */
  dirAttr!: THREE.BufferAttribute;
  constructor(public room: RoomId, public mat: string, public name?: string) {}
  /** Subdivided quad: origin o, edges u and v; the normal is u x v. uv runs u0→u1 along u and v0→v1 along v. */
  quad(o: RGB, u: RGB, v: RGB, k: Opt = {}) {
    const ul = Math.hypot(...u), vl = Math.hypot(...v), seg = (k.seg ?? 0.5) * (this.mat === 'floor' || this.mat === 'wall' ? 0.8 : 1); // light lives on vertices: finer where shadows fall
    const nu = Math.max(1, Math.round(ul / seg)), nv = Math.max(1, Math.round(vl / seg));
    n3.set(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]).normalize();
    col.set(k.color ?? '#fff');
    const [a, b, c, d] = k.uv ?? [0, 0, 1, 1], base = this.pos.length / 3, e = k.emit ?? -1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i / nu, t = j / nv;
      this.pos.push(o[0] + u[0] * s + v[0] * t, o[1] + u[1] * s + v[1] * t, o[2] + u[2] * s + v[2] * t);
      this.nor.push(n3.x, n3.y, n3.z); this.uv.push(a + (c - a) * s, b + (d - b) * t); this.col.push(col.r, col.g, col.b); this.emit.push(e);
      if (i < nu && j < nv) { const q = base + j * (nu + 1) + i, w = q + nu + 1; this.idx.push(q, q + 1, w + 1, q, w + 1, w); }
    }
  }
  /** Axis-aligned box. faces: any of n s e w t b. UVs are metres / tile unless `uv` is given. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, k: Opt = {}) {
    const f = k.faces ?? 'nsewt', T = k.tile ?? 1, X = x1 - x0, Y = y1 - y0, Z = z1 - z0;
    const q = (o: RGB, u: RGB, v: RGB, a: number, b: number, w: number, h: number) => this.quad(o, u, v, { ...k, uv: k.uv ?? [a / T, b / T, (a + w) / T, (b + h) / T] });
    if (f.includes('s')) q([x0, y0, z1], [X, 0, 0], [0, Y, 0], x0, y0, X, Y);
    if (f.includes('n')) q([x1, y0, z0], [-X, 0, 0], [0, Y, 0], -x1, y0, X, Y);
    if (f.includes('e')) q([x1, y0, z1], [0, 0, -Z], [0, Y, 0], -z1, y0, Z, Y);
    if (f.includes('w')) q([x0, y0, z0], [0, 0, Z], [0, Y, 0], z0, y0, Z, Y);
    if (f.includes('t')) q([x0, y1, z1], [X, 0, 0], [0, 0, -Z], x0, -z1, X, Z);
    if (f.includes('b')) q([x0, y0, z0], [X, 0, 0], [0, 0, Z], x0, z0, X, Z);
  }
  lv(b: Box, k: Opt = {}) { this.box(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, k); }
  /** Any three.js geometry, transformed. Sharp enough for lamps, rings and handles. */
  geo(g: THREE.BufferGeometry, m: THREE.Matrix4, k: Opt = {}) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, base = this.pos.length / 3; col.set(k.color ?? '#fff'); nm.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      v3.fromBufferAttribute(p, i).applyMatrix4(m); n3.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.pos.push(v3.x, v3.y, v3.z); this.nor.push(n3.x, n3.y, n3.z); this.uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0); this.col.push(col.r, col.g, col.b); this.emit.push(k.emit ?? -1);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i)); else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    g.dispose();
  }
  /** Cylinder between two points. */
  rod(a: RGB, b: RGB, r: number, k: Opt & { r2?: number; n?: number } = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
    const m = new THREE.Matrix4().compose(A.addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1));
    this.geo(new THREE.CylinderGeometry(k.r2 ?? r, r, L, k.n ?? 8, 1), m, k);
  }
  finish(material: THREE.Material, pivot?: RGB): THREE.Mesh {
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3;
    const p = new Float32Array(this.pos);
    if (pivot) for (let i = 0; i < n; i++) { p[i * 3] -= pivot[0]; p[i * 3 + 1] -= pivot[1]; p[i * 3 + 2] -= pivot[2]; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
    this.bakeAttr = new THREE.BufferAttribute(new Float32Array(n * 3), 3); g.setAttribute('bake', this.bakeAttr);
    this.dirAttr = new THREE.BufferAttribute(new Float32Array(n * 4), 4); g.setAttribute('bakeDir', this.dirAttr);
    material.userData.room ??= this.room; // lit.ts binds the room's reflections from this
    g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1));
    this.mesh = new THREE.Mesh(g, material); if (pivot) this.mesh.position.set(...pivot);
    this.mesh.name = `${this.room}:${this.name ?? this.mat}`;
    return this.mesh;
  }
}

/** True when the segment hits any box. */
export function blocked(b: Float64Array, ax: number, ay: number, az: number, dx: number, dy: number, dz: number): boolean {
  const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
  for (let i = 0; i < b.length; i += 6) {
    let t0 = (b[i] - ax) * ix, t1 = (b[i + 3] - ax) * ix; if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
    let u0 = (b[i + 2] - az) * iz, u1 = (b[i + 5] - az) * iz; if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
    const a = t0 > u0 ? t0 : u0, c = t1 < u1 ? t1 : u1; if (a > c || c < 0 || a > 1) continue;
    let w0 = (b[i + 1] - ay) * iy, w1 = (b[i + 4] - ay) * iy; if (w0 > w1) { const t = w0; w0 = w1; w1 = t; }
    if (Math.max(a, w0, 0) <= Math.min(c, w1, 1)) return true;
  }
  return false;
}
const pack = (bs: Box[]) => { const f = new Float64Array(bs.length * 6); bs.forEach((b, i) => f.set([b.x0, b.y0, b.z0, b.x1, b.y1, b.z1], i * 6)); return f; };
const hit = (b: Box, x0: number, z0: number, x1: number, z1: number) => b.x1 >= x0 && b.x0 <= x1 && b.z1 >= z0 && b.z0 <= z1;
const lum = (c: RGB) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;

/** Two rings of a hemisphere for ambient occlusion. */
const AO: RGB[] = [[0, 0, 1]];
for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + 0.4; AO.push([Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.78]); }
for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; AO.push([Math.cos(a) * 0.93, Math.sin(a) * 0.93, 0.37]); }
/** Offsets across a lamp, in units of its half size: soft-edged shadows where the first three rays disagree. */
const AREA: RGB[] = [[0, 0, 0], [0.9, 0.05, 0.45], [-0.9, -0.05, -0.45], [0.45, 0, -0.9], [-0.45, 0, 0.9]];

/** How much sky-less fill a room gets on top of its lamps: dark carpets need more to stay readable without the flashlight. */
const FILL: Partial<Record<RoomId, number>> = { av: 1.9, library: 1.55, gym: 0.85 };

export interface NearLight { l: BakeLight; k: number }
/** The baker the renderer should talk to: it needs lamp positions, direction probes and the queue of rooms still to bake. */
export const bakery: { current: Baker | null } = { current: null };

export class Baker {
  lights: BakeLight[] = []; emitters: Emitter[] = []; occ: Box[] = [];
  ambient: Record<RoomId, RGB>; ctx: LightCtx = { facts: new Set(), broken: new Set() };
  /** Called when a room shows new light. */
  onRoom: ((r: RoomId) => void) | null = null;
  /** Bake this room first when several are waiting. */
  focus: RoomId | null = null;
  private cache = new Map<string, Float64Array>(); private first = true;
  private waiting = new Map<RoomId, Part[]>(); private job: { room: RoomId; run: Generator<void, void> } | null = null;
  constructor(ambient: Record<RoomId, RGB>) { this.ambient = ambient; bakery.current = this; }
  emitter(f: Emitter | RGB) { return this.emitters.push(typeof f === 'function' ? f : () => f) - 1; }
  private near(l: BakeLight, r: Room) {
    if (l.rooms) return l.rooms.includes(r.id);
    const dx = Math.max(r.x0 - l.p[0], 0, l.p[0] - r.x1), dz = Math.max(r.z0 - l.p[2], 0, l.p[2] - r.z1); return dx * dx + dz * dz < l.r * l.r;
  }
  private occFor(r: Room, li: number) {
    const key = r.id + li; let o = this.cache.get(key);
    if (!o) { const l = this.lights[li]; o = pack(this.occ.filter(b => l.sun ? b.tag !== 'wall' && hit(b, r.x0, r.z0, r.x1, r.z1) : hit(b, Math.min(r.x0, l.p[0]), Math.min(r.z0, l.p[2]), Math.max(r.x1, l.p[0]), Math.max(r.z1, l.p[2])))); this.cache.set(key, o); }
    return o;
  }
  /** wrap = 1: a direction-less probe with a single shadow ray. */
  private light(l: BakeLight, o: Float64Array, x: number, y: number, z: number, nx: number, ny: number, nz: number, wrap: number): number {
    if (l.sun) {
      const [dx, dy, dz] = l.sun.dir, nd = wrap ? 0.7 : nx * dx + ny * dy + nz * dz; if (nd <= 0) return 0;
      const t = (l.sun.plane - x) / dx, hy = y + dy * t, hz = z + dz * t; let f = 0;
      for (const h of l.sun.holes) { const s = Math.min(hz - h[0], h[2] - hz, hy - h[1], h[3] - hy) / 0.12 + 0.5; f = Math.max(f, Math.min(1, s)); }
      return f <= 0 || blocked(o, x, y, z, dx * t, dy * t, dz * t) ? 0 : l.i * f * nd;
    }
    const dx = l.p[0] - x, dy = l.p[1] - y, dz = l.p[2] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > l.r * l.r) return 0;
    const d = Math.sqrt(d2) || 1e-3, nd = wrap ? 0.65 : ((nx * dx + ny * dy + nz * dz) / d + 0.12) / 1.12; if (nd <= 0) return 0;
    let open = 1; if (l.p[1] > 4) { const c = Math.min(1, Math.max(0, (dy / d - 0.4) / 0.42)); open = 0.13 + 1.2 * c * c * (3 - 2 * c); } // hung under a deep shade: a pool on the floor, dark up top
    const shade = open;
    if (wrap) { if (blocked(o, x, y, z, dx * 0.97, dy * 0.97, dz * 0.97)) return 0; }
    else {
      const s = l.p[1] > 2.2 ? 0.34 : 0.13; let n = 0, k = 0;
      for (; k < 5; k++) { if (k === 3 && (n === 0 || n === 3)) break; const a = AREA[k]; if (!blocked(o, x, y, z, (dx + a[0] * s) * 0.97, (dy + a[1] * s) * 0.97, (dz + a[2] * s) * 0.97)) n++; }
      if (!n) return 0; open = shade * n / k;
    }
    const w = 1 - d2 / (l.r * l.r); return l.i * 1.6 * open * nd * w * w / (0.35 + d2 * 0.3);
  }
  /** The first call bakes at once. Later calls queue the rooms; advance() works through them and swaps each room in whole. */
  bake(parts: Part[], ctx: LightCtx) {
    this.ctx = ctx;
    for (const p of parts) { const a = this.waiting.get(p.room); if (!a) this.waiting.set(p.room, [p]); else if (!a.includes(p)) a.push(p); }
    if (this.job && this.waiting.has(this.job.room)) this.job = null; // restart with the new light
    if (this.first) { this.first = false; this.advance(Infinity); }
  }
  get busy() { return this.job !== null || this.waiting.size > 0; }
  /** Spend up to `ms` on waiting rooms. */
  advance(ms: number) {
    const end = performance.now() + ms;
    while (this.job || this.waiting.size) {
      if (!this.job) {
        const room = this.focus && this.waiting.has(this.focus) ? this.focus : this.waiting.keys().next().value!, parts = this.waiting.get(room)!;
        this.waiting.delete(room); this.job = { room, run: this.work(room, parts, this.ctx) };
      }
      while (!this.job.run.next().done) if (performance.now() >= end) return;
      const r = this.job.room; this.job = null; this.onRoom?.(r);
      if (performance.now() >= end) return;
    }
  }
  private *work(id: RoomId, ps: Part[], ctx: LightCtx): Generator<void, void> {
    const em = this.emitters.map(e => e(ctx)), r = rooms[id], amb = this.ambient[id], fill = FILL[id] ?? 1.05;
    const ls = this.lights.map((l, i) => ({ l, i })).filter(({ l }) => (!l.on || l.on(ctx)) && this.near(l, r)).map(({ l, i }) => ({ l, o: this.occFor(r, i), y: lum(l.c) }));
    const localBoxes = this.occ.filter(b => hit(b, r.x0 - 0.1, r.z0 - 0.1, r.x1 + 0.1, r.z1 + 0.1));
    const cells = new Map<number, Float64Array>();
    const cx = (v: number) => Math.min(r.x1 - 0.08, Math.max(r.x0 + 0.08, v)), cz = (v: number) => Math.min(r.z1 - 0.08, Math.max(r.z0 + 0.08, v)), cy = (v: number) => Math.min(r.h - 0.02, Math.max(0.02, v));

    // one coloured bounce: sample the lit shell, then let every sample glow with its own paint
    const vpl: number[] = [], X = r.x1 - r.x0, Z = r.z1 - r.z0;
    for (const p of ps) {
      const area = p.name ? 0 : p.mat === 'floor' ? X * Z : p.mat === 'wall' ? 2 * (X + Z) * Math.min(r.h, 3.4) : 0; if (!area) continue;
      const count = p.emit.length, want = p.mat === 'floor' ? 56 : 64, k = area / want * 0.62 / Math.PI;
      for (let q = 0; q < want; q++) {
        const i = Math.floor((q * 0.6180339887 % 1) * count), j = i * 3, nx = p.nor[j], ny = p.nor[j + 1], nz = p.nor[j + 2];
        const x = cx(p.pos[j] + nx * 0.03), y = cy(p.pos[j + 1] + ny * 0.03), z = cz(p.pos[j + 2] + nz * 0.03); let R = 0, G = 0, B = 0;
        for (const { l, o } of ls) { const f = this.light(l, o, x, y, z, nx, ny, nz, 0); R += l.c[0] * f; G += l.c[1] * f; B += l.c[2] * f; }
        if (R + G + B > 0.02) vpl.push(x, y, z, nx, ny, nz, R * p.col[j] * k, G * p.col[j + 1] * k, B * p.col[j + 2] * k);
      }
      yield;
    }

    const out = ps.map(p => ({ p, c: new Float32Array(p.emit.length * 3), d: new Float32Array(p.emit.length * 4) }));
    // small props pack many vertices into a few centimetres: one calculation serves all that share a spot and a facing
    const seen = new Map<number, number>(), oct = (v: number) => Math.round(v * 2.5 + 3); let n0 = 0;
    for (const [pi, { p, c: out3, d: out4 }] of out.entries()) for (let i = 0, n = p.emit.length; i < n; i++) {
      if ((++n0 & 63) === 63) yield;
      const j = i * 3, j4 = i * 4;
      if (p.emit[i] >= 0) { const e = em[p.emit[i]]; out3[j] = e[0]; out3[j + 1] = e[1]; out3[j + 2] = e[2]; out4[j4 + 3] = -1; continue; }
      const nx = p.nor[j], ny = p.nor[j + 1], nz = p.nor[j + 2], x = cx(p.pos[j] + nx * 0.02), z = cz(p.pos[j + 2] + nz * 0.02), y = cy(p.pos[j + 1] + ny * 0.02);
      const key = ((Math.round((x - r.x0) / 0.06) * 1024 + Math.round((z - r.z0) / 0.06)) * 160 + Math.round(y / 0.06)) * 512 + (oct(nx) * 8 + oct(ny)) * 8 + oct(nz), was = seen.get(key);
      if (was !== undefined) { const o = out[Math.floor(was / 4194304)], q = was % 4194304; for (let e = 0; e < 3; e++) out3[j + e] = o.c[q * 3 + e]; for (let e = 0; e < 4; e++) out4[j4 + e] = o.d[q * 4 + e]; continue; }
      seen.set(key, pi * 4194304 + i);
      // ambient occlusion, against boxes near this 2 m cell
      const gx = x >> 1, gz = z >> 1, ck = gx * 64 + gz; let near = cells.get(ck);
      if (!near) { near = pack(localBoxes.filter(b => hit(b, gx * 2 - 1.1, gz * 2 - 1.1, gx * 2 + 3.1, gz * 2 + 3.1))); cells.set(ck, near); }
      const flat = Math.abs(ny) > 0.7, tl = flat ? 1 : Math.hypot(nx, nz) || 1, tx = flat ? 1 : nz / tl, tz = flat ? 0 : -nx / tl, bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx;
      let open = 0;
      for (const a of AO) {
        const dx = tx * a[0] + bx * a[1] + nx * a[2], dy = by * a[1] + ny * a[2], dz = tz * a[0] + bz * a[1] + nz * a[2];
        if (y + dy * 0.9 < 0 || y + dy * 0.9 > r.h) { open += 0.45; continue; }
        if (!blocked(near, x, y, z, dx * 0.9, dy * 0.9, dz * 0.9)) open++;
      }
      const ao = 0.14 + 0.86 * open / AO.length, aod = Math.sqrt(ao), ab = ao * ao * (0.85 + 0.15 * ny) * fill;
      let R = amb[0] * ab, G = amb[1] * ab, B = amb[2] * ab, sum = R * 0.3 + G * 0.59 + B * 0.11, Dx = 0, Dy = 0, Dz = 0;
      for (let q = 0; q < vpl.length; q += 9) {
        const dx = vpl[q] - x, dy = vpl[q + 1] - y, dz = vpl[q + 2] - z, cr = nx * dx + ny * dy + nz * dz; if (cr <= 0) continue;
        const cs = -(vpl[q + 3] * dx + vpl[q + 4] * dy + vpl[q + 5] * dz); if (cs <= 0) continue;
        const d2 = dx * dx + dy * dy + dz * dz + 0.8, f = cr * cs / (d2 * d2) * ao, fr = vpl[q + 6] * f, fg = vpl[q + 7] * f, fb = vpl[q + 8] * f;
        R += fr; G += fg; B += fb; const w = (fr * 0.3 + fg * 0.59 + fb * 0.11) / Math.sqrt(d2); sum += w * Math.sqrt(d2); Dx += dx * w; Dy += dy * w; Dz += dz * w;
      }
      for (const { l, o, y: ly } of ls) {
        const f = this.light(l, o, x, y, z, nx, ny, nz, 0) * aod; if (!f) continue;
        R += l.c[0] * f; G += l.c[1] * f; B += l.c[2] * f; const w = f * ly; sum += w;
        if (l.sun) { Dx += l.sun.dir[0] * w; Dy += l.sun.dir[1] * w; Dz += l.sun.dir[2] * w; }
        else { const dx = l.p[0] - x, dy = l.p[1] - y, dz = l.p[2] - z, q = w / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1); Dx += dx * q; Dy += dy * q; Dz += dz * q; }
      }
      out3[j] = R; out3[j + 1] = G; out3[j + 2] = B; const inv = 1 / (sum || 1);
      out4[j4] = Dx * inv; out4[j4 + 1] = Dy * inv; out4[j4 + 2] = Dz * inv; out4[j4 + 3] = ao;
    }
    for (const { p, c, d } of out) { (p.bakeAttr.array as Float32Array).set(c); (p.dirAttr.array as Float32Array).set(d); p.bakeAttr.needsUpdate = p.dirAttr.needsUpdate = true; }
  }
  /** Direction-less light for actors. `dir`, when given, receives the dominant direction (length 0..1). */
  probe(id: RoomId, x: number, y: number, z: number, ctx: LightCtx, out: THREE.Color, dir?: THREE.Vector3) {
    const r = rooms[id], a = this.ambient[id]; out.setRGB(a[0], a[1], a[2]); let sum = lum(a) * 1.6; dir?.set(0, 0, 0);
    this.lights.forEach((l, i) => {
      if ((l.on && !l.on(ctx)) || !this.near(l, r)) return; const f = this.light(l, this.occFor(r, i), x, y, z, 0, 0, 0, 1); if (!f) return;
      out.r += l.c[0] * f; out.g += l.c[1] * f; out.b += l.c[2] * f;
      if (dir) { const w = f * lum(l.c); sum += w; if (l.sun) v3.set(...l.sun.dir); else v3.set(l.p[0] - x, l.p[1] - y, l.p[2] - z).normalize(); dir.addScaledVector(v3, w); }
    });
    dir?.multiplyScalar(1 / sum); return out;
  }
  /** Lamps that are on and can be seen from a point in this room, strongest first. */
  lampsAt(id: RoomId, x: number, y: number, z: number): NearLight[] {
    const r = rooms[id], out: NearLight[] = [];
    for (const [i, l] of this.lights.entries()) {
      if ((l.on && !l.on(this.ctx)) || !this.near(l, r)) continue;
      if (l.sun) { out.push({ l, k: l.i * 0.6 }); continue; }
      const d2 = (l.p[0] - x) ** 2 + (l.p[1] - y) ** 2 + (l.p[2] - z) ** 2, w = 1 - d2 / (l.r * l.r); if (w > 0 && !blocked(this.occFor(r, i), x, y, z, (l.p[0] - x) * 0.96, (l.p[1] - y) * 0.96, (l.p[2] - z) * 0.96)) out.push({ l, k: l.i * w * w * lum(l.c) / (0.35 + d2 * 0.3) });
    }
    return out.sort((a, b) => b.k - a.k);
  }
  /** Rooms whose light changes between two contexts. */
  changed(a: LightCtx, b: LightCtx): Set<RoomId> {
    const s = new Set<RoomId>();
    for (const l of this.lights) if (l.on && l.on(a) !== l.on(b)) for (const r of Object.values(rooms)) if (this.near(l, r)) s.add(r.id);
    return s;
  }
}
