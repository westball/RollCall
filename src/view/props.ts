/** Shapes and furniture for the school. Everything is modelled in local metres and merged into room meshes. */
import * as THREE from 'three';
import { Part, type Opt, type RGB, type UV } from './build.ts';

export type Mat = 'wall' | 'floor' | 'ceil' | 'paint' | 'metal' | 'wood' | 'atlas' | 'glass';
export type Get = (m: Mat) => Part;
type C = THREE.ColorRepresentation;
const col = new THREE.Color(), c2 = new THREE.Color(), A = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3(), Q = new THREE.Vector3();
const nm = new THREE.Matrix3();
export const m4 = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s: number | RGB = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
/** Low graphics: plain boxes and fewer sides on everything round. */
let lean = false;
export const setLean = (v: boolean) => { lean = v; };
/** A part whose bars and turned shapes follow the setting above. */
export class Shape extends Part { override rod(a: RGB, b: RGB, r: number, k: Opt & { r2?: number; n?: number } = {}) { super.rod(a, b, r, lean ? { ...k, n: Math.min(k.n ?? 8, r > 0.05 ? 8 : r > 0.012 ? 4 : 3) } : k); } }
/** Small deterministic generator, so clutter is the same every visit. */
export function dice(seed: number) { let s = (seed * 7919 + 13) % 2147483647; const f = () => (s = (s * 16807) % 2147483647) / 2147483647; f(); f(); return { f, r: (a: number, b: number) => a + (b - a) * f(), pick: <T>(q: readonly T[]) => q[Math.floor(f() * q.length)], chance: (p: number) => f() < p }; }
export const shade = (c: C, k: number) => new THREE.Color(c).multiplyScalar(k);

/** Move everything added to a part since vertex `from`. */
export function xform(p: Part, from: number, m: THREE.Matrix4) {
  nm.getNormalMatrix(m);
  for (let i = from * 3; i < p.pos.length; i += 3) { A.set(p.pos[i], p.pos[i + 1], p.pos[i + 2]).applyMatrix4(m); p.pos[i] = A.x; p.pos[i + 1] = A.y; p.pos[i + 2] = A.z; N.set(p.nor[i], p.nor[i + 1], p.nor[i + 2]).applyMatrix3(nm).normalize(); p.nor[i] = N.x; p.nor[i + 1] = N.y; p.nor[i + 2] = N.z; }
}
export const count = (p: Part) => p.pos.length / 3;
export function at(p: Part, m: THREE.Matrix4, f: () => void) { const n = count(p); f(); xform(p, n, m); }

export interface Box3 extends Opt { r?: number; grain?: 0 | 1 | 2; skip?: string; low?: C }
/** Box with a rounded-looking edge: 24 shared vertices, so it costs no more to light than a plain one. */
export function rbox(p: Part, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, k: Box3 = {}) {
  const lo = [x0, y0, z0], hi = [x1, y1, z1], r = lean ? 0 : Math.min(k.r ?? 0.006, (x1 - x0) * 0.45, (y1 - y0) * 0.45, (z1 - z0) * 0.45), T = k.tile ?? 1, base = count(p), e = k.emit ?? -1, skip = k.skip ?? '';
  col.set(k.color ?? '#fff'); if (k.low) c2.set(k.low); const o = (x0 * 0.37 + y0 * 0.61 + z0 * 0.83) % 1;
  const dead = (ax: number, s: number) => skip.includes('wbn'[ax] && s < 0 ? 'wbn'[ax] : 'ets'[ax]);
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) for (let c = 0; c < 4; c++) { // vertices of the face on +-ax
    const b = (ax + 1) % 3, d = (ax + 2) % 3, sb = c & 1 ? 1 : -1, sd = c & 2 ? 1 : -1, v = [0, 0, 0], n = [0, 0, 0];
    v[ax] = s > 0 ? hi[ax] : lo[ax]; v[b] = sb > 0 ? hi[b] - r : lo[b] + r; v[d] = sd > 0 ? hi[d] - r : lo[d] + r; n[ax] = s;
    const g = k.grain ?? 1, va = g === ax ? (ax === 1 ? 2 : 1) : g, ua = 3 - ax - va, u = k.uv ? k.uv[0] + (k.uv[2] - k.uv[0]) * (v[ua] - lo[ua]) / (hi[ua] - lo[ua]) : v[ua] / T + o, w = k.uv ? k.uv[1] + (k.uv[3] - k.uv[1]) * (v[va] - lo[va]) / (hi[va] - lo[va]) : v[va] / T + o * 0.7;
    p.pos.push(...v); p.nor.push(...n); p.uv.push(u, w); const q = k.low && v[1] < (y0 + y1) / 2 ? c2 : col; p.col.push(q.r, q.g, q.b); p.emit.push(e);
  }
  const id = (ax: number, s: number, sb: number, sd: number) => base + ax * 8 + (s > 0 ? 4 : 0) + (sb > 0 ? 1 : 0) + (sd > 0 ? 2 : 0);
  const vert = (ax: number, c: number[]) => id(ax, c[ax], c[(ax + 1) % 3], c[(ax + 2) % 3]);
  const tri = (a: number, b: number, c: number) => { const P = p.pos, M = p.nor, ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2], d = (uy * vz - uz * vy) * (M[a * 3] + M[b * 3] + M[c * 3]) + (uz * vx - ux * vz) * (M[a * 3 + 1] + M[b * 3 + 1] + M[c * 3 + 1]) + (ux * vy - uy * vx) * (M[a * 3 + 2] + M[b * 3 + 2] + M[c * 3 + 2]); if (d >= 0) p.idx.push(a, b, c); else p.idx.push(a, c, b); };
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) if (!dead(ax, s)) { tri(id(ax, s, -1, -1), id(ax, s, 1, -1), id(ax, s, 1, 1)); tri(id(ax, s, -1, -1), id(ax, s, 1, 1), id(ax, s, -1, 1)); }
  if (lean) return;
  for (let c = 0; c < 3; c++) for (const sa of [-1, 1]) for (const sb of [-1, 1]) { const a = (c + 1) % 3, b = (c + 2) % 3; if (dead(a, sa) || dead(b, sb)) continue; const s0 = [0, 0, 0], s1 = [0, 0, 0]; s0[a] = s1[a] = sa; s0[b] = s1[b] = sb; s0[c] = -1; s1[c] = 1; const q = [vert(a, s0), vert(a, s1), vert(b, s1), vert(b, s0)]; tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]); }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { if (dead(0, sx) || dead(1, sy) || dead(2, sz)) continue; const s = [sx, sy, sz]; tri(vert(0, s), vert(1, s), vert(2, s)); }
}
/** Round bar through points, with a radius that may change along it. */
export function tube(p: Part, pts: RGB[], r: number | ((t: number) => number), k: Opt & { n?: number; seg?: number; smooth?: boolean; cap?: boolean } = {}) {
  const v = pts.map(q => new THREE.Vector3(...q)), n = lean ? Math.min(k.n ?? 6, 4) : k.n ?? 6; let path = v;
  if (k.smooth !== false && v.length > 2) path = new THREE.CatmullRomCurve3(v, false, 'centripetal').getPoints(Math.ceil((k.seg ?? (v.length - 1) * 4) * (lean ? 0.5 : 1)));
  const base = count(p), nx = new THREE.Vector3(), ny = new THREE.Vector3(), t = new THREE.Vector3(); col.set(k.color ?? '#fff'); let len = 0;
  for (let i = 0; i < path.length; i++) {
    t.copy(path[Math.min(path.length - 1, i + 1)]).sub(path[Math.max(0, i - 1)]).normalize();
    if (!i) nx.set(Math.abs(t.y) > 0.9 ? 1 : 0, Math.abs(t.y) > 0.9 ? 0 : 1, 0); nx.addScaledVector(t, -nx.dot(t)); if (nx.lengthSq() < 1e-6) nx.set(t.z, t.x, t.y); nx.normalize(); ny.crossVectors(t, nx); if (i) len += path[i].distanceTo(path[i - 1]);
    const q = typeof r === 'number' ? r : r(i / (path.length - 1));
    for (let j = 0; j <= n; j++) { const a = j / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); N.copy(nx).multiplyScalar(c).addScaledVector(ny, s); p.pos.push(path[i].x + N.x * q, path[i].y + N.y * q, path[i].z + N.z * q); p.nor.push(N.x, N.y, N.z); p.uv.push(j / n * 0.25, len); p.col.push(col.r, col.g, col.b); p.emit.push(k.emit ?? -1); if (i < path.length - 1 && j < n) { const a0 = base + i * (n + 1) + j, b0 = a0 + n + 1; p.idx.push(a0, a0 + 1, b0 + 1, a0, b0 + 1, b0); } }
  }
}
/** Turned shape: [radius, height] pairs from the bottom. */
export function lathe(p: Part, prof: [number, number][], x: number, y: number, z: number, k: Opt & { n?: number } = {}) { p.geo(new THREE.LatheGeometry(prof.map(q => new THREE.Vector2(...q)), lean ? Math.min(8, k.n ?? 14) : k.n ?? 14), m4(x, y, z), k); }
export function ball(p: Part, x: number, y: number, z: number, r: number | RGB, k: Opt & { n?: number } = {}) { const n = lean ? Math.max(5, Math.round((k.n ?? 10) * 0.55)) : k.n ?? 10; p.geo(new THREE.SphereGeometry(1, n, Math.max(4, Math.round(n * 0.7))), m4(x, y, z, 0, 0, 0, r), k); }
/** Curved sheet with two skins. f(u,v) gives a point; u and v run 0..1. */
export function shell(p: Part, f: (u: number, v: number) => RGB, nu: number, nv: number, thick: number, k: Opt = {}) {
  col.set(k.color ?? '#fff'); const e = 1e-3;
  for (const s of [1, -1]) { const base = count(p);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; A.set(...f(u, v)); B.set(...f(Math.min(1, u + e), v)).sub(Q.set(...f(Math.max(0, u - e), v))); N.set(...f(u, Math.min(1, v + e))).sub(Q.set(...f(u, Math.max(0, v - e)))); B.cross(N).normalize().multiplyScalar(s); A.addScaledVector(B, thick / 2); p.pos.push(A.x, A.y, A.z); p.nor.push(B.x, B.y, B.z); p.uv.push(k.uv ? k.uv[0] + (k.uv[2] - k.uv[0]) * u : u * 0.4, k.uv ? k.uv[1] + (k.uv[3] - k.uv[1]) * v : v * 0.4); p.col.push(col.r, col.g, col.b); p.emit.push(k.emit ?? -1); if (i < nu && j < nv) { const a = base + j * (nu + 1) + i, b = a + nu + 1; if (s > 0) p.idx.push(a, a + 1, b + 1, a, b + 1, b); else p.idx.push(a, b + 1, a + 1, a, b, b + 1); } } }
}
const face = (p: Part, x: number, y: number, z: number, w: number, h: number, k: Opt = {}) => p.quad([x - w / 2, y - h / 2, z], [w, 0, 0], [0, h, 0], { seg: 9, ...k });
export type Art = (name: string) => UV;

// --------------------------------------------------------------- school furniture
/** One student locker, 0.42 x 1.9, back at z = 0. */
export function locker(g: Get, art: Art, c: C, i: number, w = 0.42) {
  const d = dice(i + 3), m = g('metal'), a = g('atlas'), y0 = 0.1, y1 = 2.0, base = new THREE.Color(c).offsetHSL(d.r(-0.008, 0.008), d.r(-0.05, 0.02), d.r(-0.03, 0.02)), dark = shade(base, 0.25), W = w / 2, D = 0.05;
  rbox(m, -W, 0.02, 0, W, y0, D * 0.8, { color: shade(base, 0.45), skip: 'nb' }); m.quad([-W, y0, D * 0.62], [w, 0, 0], [0, y1 - y0, 0], { color: dark, seg: 9 });
  const ajar = d.chance(0.06) ? 0.12 : 0, n = [m, a].map(count), dx = d.r(0, 9);
  rbox(m, -W + 0.006, y0 + 0.006, D * 0.62, W - 0.006, y1 - 0.006, D, { color: base, r: 0.007, skip: 'n', uv: [dx, 0.02, dx + 0.42, 1.92] });
  // stamped border gives the door its pressed look
  for (const [x0, q0, x1, q1] of [[-W + 0.035, 0.62, -W + 0.041, 1.56], [W - 0.041, 0.62, W - 0.035, 1.56]]) m.quad([x0, q0, D + 0.0008], [x1 - x0, 0, 0], [0, q1 - q0, 0], { color: shade(base, 0.55), seg: 9 });
  for (const s of [0.2, 1.68]) for (let v = 0; v < 5; v++) { const y = s + v * 0.045; m.quad([-0.1, y, D + 0.001], [0.2, 0, 0], [0, 0.026, 0.012], { color: base, seg: 9 }); m.quad([-0.1, y + 0.026, D + 0.013], [0.2, 0, 0], [0, 0.002, -0.012], { color: dark, seg: 9 }); m.quad([-0.1, y + 0.027, D + 0.0012], [0.2, 0, 0], [0, 0.012, 0], { color: '#080808', seg: 9 }); }
  rbox(m, 0.075, 0.96, D - 0.002, 0.145, 1.16, D + 0.004, { color: '#8d8f8e', r: 0.004, skip: 'n' }); face(m, 0.11, 1.05, D + 0.0045, 0.045, 0.13, { color: '#141414' }); rbox(m, 0.098, 1.07, D, 0.122, 1.1, D + 0.022, { color: '#b9bbb8', r: 0.004 });
  if (d.chance(0.55)) { m.rod([0.11, 1.05, D + 0.012], [0.11, 1.05, D + 0.028], 0.02, { color: '#5d6166', n: 10 }); tube(m, [[0.098, 1.06, D + 0.02], [0.1, 1.09, D + 0.02], [0.12, 1.09, D + 0.02], [0.122, 1.06, D + 0.02]], 0.0035, { color: '#c4c6c4', n: 4, seg: 5 }); }
  face(a, -0.06, 1.6, D + 0.002, 0.075, 0.032, { uv: art('plate') }); for (const y of [0.3, 1.05, 1.8]) m.rod([-W + 0.003, y, D], [-W + 0.003, y + 0.07, D], 0.006, { color: shade(base, 0.7), n: 5 });
  if (d.chance(0.8)) { const k = d.pick(['rust0', 'rust1']); face(a, d.r(-0.03, 0.03), 0.2, D + 0.0015, 0.4, 0.2, { uv: art(k) }); }
  if (d.chance(0.22)) { const q = count(a); face(a, 0, 0, 0, d.r(0.07, 0.12), d.r(0.07, 0.12), { uv: art(d.pick(['sticker0', 'sticker1', 'sticker2', 'sticker3'])) }); xform(a, q, m4(d.r(-0.08, 0.06), d.r(1.2, 1.5), D + 0.002, 0, 0, d.r(-0.3, 0.3))); }
  if (d.chance(0.12)) face(a, 0.03, 1.36, D + 0.0022, 0.16, 0.21, { uv: art(d.pick(['sheet0', 'sheet3', 'sheet5'])) });
  if (ajar) { const M = m4(-W, 0, D * 0.62).multiply(m4(0, 0, 0, 0, -ajar)).multiply(m4(W, 0, -D * 0.62)); [m, a].forEach((q, j) => xform(q, n[j], M)); }
}
/** Lay-in fluorescent, 1.2 x 0.6, long side along x, lens facing down at y = 0. */
export function troffer(g: Get, art: Art, emit: number, k: { broken?: boolean; seed?: number } = {}) {
  const m = g('metal'), a = g('atlas'), d = dice(k.seed ?? 1);
  for (const [x0, z0, x1, z1] of [[-0.62, -0.32, 0.62, -0.27], [-0.62, 0.27, 0.62, 0.32], [-0.62, -0.27, -0.57, 0.27], [0.57, -0.27, 0.62, 0.27]]) rbox(m, x0, -0.035, z0, x1, 0, z1, { color: '#c9c7bd', r: 0.008, skip: 't' });
  if (!k.broken) { a.quad([-0.57, -0.016, -0.27], [1.14, 0, 0], [0, 0, 0.54], { uv: art('lens2'), emit, seg: 9 }); return; }
  // lens gone: reflector, tubes, one hanging
  m.quad([-0.57, -0.002, -0.27], [1.14, 0, 0], [0, 0, 0.54], { color: '#77756c', seg: 9 }); for (const z of [-0.12, 0.12]) { m.rod([-0.52, -0.02, z], [0.52, z > 0 ? -0.02 : -0.02, z], 0.013, { emit: z > 0 ? emit : undefined, color: '#c9ccc6', n: 6 }); for (const x of [-0.54, 0.54]) rbox(m, x - 0.02, -0.04, z - 0.02, x + 0.02, 0, z + 0.02, { color: '#dedbd0' }); }
  void d;
}
export function sheets(g: Get, art: Art, w: number, h: number, seed: number, n: number) {
  const a = g('atlas'), p = g('paint'), wd = g('wood'), d = dice(seed); face(a, 0, 0, 0.012, w, h, { uv: art('corkOnly') });
  for (const [x0, y0, x1, y1] of [[-w / 2 - 0.03, -h / 2 - 0.03, w / 2 + 0.03, -h / 2 + 0.02], [-w / 2 - 0.03, h / 2 - 0.02, w / 2 + 0.03, h / 2 + 0.03]]) rbox(wd, x0, y0, 0, x1, y1, 0.028, { color: '#6b4a2a', grain: 0, skip: 'n' }); for (const s of [-1, 1]) rbox(wd, s * w / 2 - 0.025, -h / 2, 0, s * w / 2 + 0.025, h / 2, 0.026, { color: '#6b4a2a', skip: 'n' });
  for (let i = 0; i < n; i++) { const pw = d.r(0.15, 0.26), ph = pw * d.r(1.15, 1.4), x = d.r(-w / 2 + 0.14, w / 2 - 0.14), y = d.r(-h / 2 + 0.17, h / 2 - 0.17), z = 0.014 + i * 0.0012, r = d.r(-0.14, 0.14), curl = d.r(0, 0.03), q = count(a);
    const u = art(d.pick(['sheet0', 'sheet1', 'sheet2', 'sheet3', 'sheet4', 'sheet5', 'sheet6', 'sheet7'])), t = d.pick(['#fff', '#fff', '#f3e3a0', '#cfe2ea', '#f0cdbb']);
    for (let s = 0; s < 3; s++) { const v0 = s / 3, v1 = (s + 1) / 3, z0 = curl * (1 - v0) ** 3, z1 = curl * (1 - v1) ** 3; a.quad([-pw / 2, -ph / 2 + ph * v0, z0], [pw, 0, 0], [0, ph / 3, z1 - z0], { uv: [u[0], u[1] + (u[3] - u[1]) * v0, u[2], u[1] + (u[3] - u[1]) * v1], color: t, seg: 9 }); }
    xform(a, q, m4(x, y, z, 0, 0, r)); ball(p, x + Math.sin(-r) * ph * 0.44, y + ph * 0.44, z + 0.008, 0.009, { color: d.pick(['#b03226', '#2f5f94', '#d9b23a', '#3f7a4a']), n: 6 }); }
}
export function extinguisher(g: Get, art: Art) {
  const m = g('metal'), a = g('atlas'); rbox(m, -0.05, 0.2, 0, 0.05, 0.42, 0.03, { color: '#3a3c3c' });
  lathe(m, [[0, 0], [0.066, 0.004], [0.07, 0.02], [0.07, 0.38], [0.055, 0.43], [0.025, 0.455], [0.022, 0.48], [0, 0.48]], 0, 0, 0.1, { color: '#a5201a', n: 18 }); face(a, 0, 0.23, 0.1711, 0.085, 0.13, { uv: art('extLabel') });
  rbox(m, -0.02, 0.475, 0.08, 0.02, 0.515, 0.12, { color: '#1b1b1c' }); rbox(m, -0.012, 0.515, 0.03, 0.012, 0.53, 0.15, { color: '#1b1b1c' }); rbox(m, -0.012, 0.545, 0.05, 0.012, 0.557, 0.16, { color: '#1b1b1c' }); m.rod([0.03, 0.495, 0.1], [0.05, 0.495, 0.1], 0.016, { color: '#d9c25a', n: 10 });
  tube(m, [[-0.015, 0.49, 0.1], [-0.08, 0.46, 0.11], [-0.092, 0.3, 0.12], [-0.08, 0.16, 0.12]], 0.009, { color: '#151515', n: 6 }); m.rod([-0.08, 0.16, 0.12], [-0.076, 0.08, 0.12], 0.012, { r2: 0.02, color: '#151515' }); face(a, 0, 0.82, 0.006, 0.2, 0.26, { uv: art('extSign') });
}
export function fountain(g: Get) {
  const m = g('metal'); rbox(m, -0.21, 0.42, 0, 0.21, 0.86, 0.22, { color: '#a9adab', r: 0.02 }); rbox(m, -0.23, 0.86, 0, 0.23, 0.9, 0.245, { color: '#c3c7c5', r: 0.012 });
  lathe(m, [[0.13, 0.008], [0.125, 0.004], [0.11, -0.02], [0.07, -0.045], [0.0, -0.05]], 0, 0.9, 0.125, { color: '#6d7271', n: 18 }); m.rod([0.12, 0.9, 0.06], [0.12, 0.94, 0.07], 0.01, { color: '#d6d9d7' }); m.rod([0.12, 0.94, 0.07], [0.09, 0.95, 0.1], 0.009, { color: '#d6d9d7' }); rbox(m, -0.03, 0.8, 0.22, 0.03, 0.83, 0.232, { color: '#3b3e3e' });
  for (let i = 0; i < 6; i++) m.quad([-0.14, 0.47 + i * 0.035, 0.2215], [0.28, 0, 0], [0, 0.016, 0], { color: '#1c1e1e', seg: 9 }); m.rod([0, 0.42, 0.06], [0, 0.1, 0.06], 0.02, { color: '#8d8a78' }); rbox(m, -0.24, 0.9, 0, 0.24, 1.35, 0.012, { color: '#b5b9b6', skip: 'n' });
}
export function trophyCase(g: Get, art: Art, w: number, led: number) {
  const wd = g('wood'), m = g('metal'), a = g('atlas'), gl = g('glass'), d = dice(77), H0 = 0.45, H1 = 2.15, D = 0.2, dk = '#4a2c16';
  face(wd, 0, (H0 + H1) / 2, 0.012, w, H1 - H0, { color: '#3a2212', uv: [0, 0, w, 1.7] }); rbox(wd, -w / 2 - 0.05, H0 - 0.36, 0, w / 2 + 0.05, H0, D, { color: dk, grain: 0, r: 0.01, skip: 'n' }); rbox(wd, -w / 2 - 0.08, H1, 0, w / 2 + 0.08, H1 + 0.08, D + 0.02, { color: dk, grain: 0, r: 0.014, skip: 'n' }); for (const s of [-1, 1]) rbox(wd, s * (w / 2 + 0.025) - 0.025, H0, 0, s * (w / 2 + 0.025) + 0.025, H1, D, { color: dk, r: 0.01, skip: 'n' }); rbox(wd, -0.02, H0, D - 0.03, 0.02, H1, D, { color: dk });
  for (let i = 0; i < 4; i++) { const x = -w / 2 + (i + 0.5) * w / 4; rbox(wd, x - w / 8 + 0.02, H0 - 0.33, D, x + w / 8 - 0.02, H0 - 0.03, D + 0.012, { color: '#5a3820', grain: 0 }); }
  g('paint').box(-w / 2 + 0.05, H1 - 0.025, D - 0.05, w / 2 - 0.05, H1 - 0.012, D - 0.03, { emit: led, seg: 9 });
  for (const y of [H0 + 0.02, 1.0, 1.55]) { gl.box(-w / 2, y, 0.02, w / 2, y + 0.01, D - 0.03, { color: '#9fc6c0', seg: 9 }); let x = -w / 2 + 0.16; while (x < w / 2 - 0.12) { const h = d.r(0.2, 0.42), r = h * 0.2, gold = d.pick(['#c99a35', '#b98a2c', '#b9bcc0', '#a8703a']), z = 0.09;
      if (d.chance(0.22)) { rbox(wd, x - 0.11, y + 0.01, z - 0.02, x + 0.11, y + 0.3, z, { color: '#2a180c' }); face(a, x, y + 0.155, z + 0.001, 0.18, 0.25, { uv: art(d.pick(['photo0', 'photo1'])) }); x += 0.32; continue; }
      rbox(m, x - r * 0.8, y + 0.01, z - 0.045, x + r * 0.8, y + 0.06, z + 0.045, { color: '#17120e', r: 0.005 }); lathe(m, [[r * 0.5, 0], [r * 0.15, h * 0.12], [r * 0.13, h * 0.3], [r * 0.5, h * 0.42], [r * 0.95, h * 0.7], [r * 1.05, h * 0.92], [r * 0.95, h * 0.92], [r * 0.4, h * 0.5]], x, y + 0.06, z, { color: gold, n: 12 }); for (const s of [-1, 1]) tube(m, [[x + s * r * 0.95, y + 0.06 + h * 0.85, z], [x + s * r * 1.6, y + 0.06 + h * 0.78, z], [x + s * r * 1.35, y + 0.06 + h * 0.52, z], [x + s * r * 0.6, y + 0.06 + h * 0.48, z]], 0.006, { color: gold, n: 4, seg: 7 }); x += r * 2 + d.r(0.1, 0.3); } }
  gl.quad([-w / 2, H0, D - 0.006], [w, 0, 0], [0, H1 - H0, 0], { color: '#bfe0e0', seg: 9 });
}
/** Cast-iron radiator from x = 0 to w. */
export function radiator(g: Get, w: number) {
  const m = g('metal'), n = Math.round(w / 0.075); for (let i = 0; i < n; i++) { const x = (i + 0.5) * w / n; rbox(m, x - 0.028, 0.14, 0.03, x + 0.028, 0.66, 0.14, { color: '#b7ac92', r: 0.022 }); }
  m.rod([0, 0.2, 0.085], [w, 0.2, 0.085], 0.022, { color: '#9f957e' }); m.rod([0, 0.6, 0.085], [w, 0.6, 0.085], 0.022, { color: '#9f957e' }); for (const x of [0.06, w - 0.06]) rbox(m, x - 0.025, 0, 0.05, x + 0.025, 0.16, 0.12, { color: '#9f957e' }); m.rod([w, 0.2, 0.085], [w + 0.1, 0.2, 0.085], 0.016, { color: '#8a8470' }); m.rod([w + 0.1, 0, 0.085], [w + 0.1, 0.3, 0.085], 0.016, { color: '#8a8470' }); lathe(m, [[0.03, 0], [0.035, 0.02], [0.02, 0.03]], w + 0.1, 0.3, 0.085, { color: '#5a2a20' });
}
/** Plastic shell chair facing -z, seat centre at the origin. One part, so it can also fall over. */
export function chair(p: Part, c: C) {
  shell(p, (u, v) => { const x = (u - 0.5) * 0.42, z = 0.2 - v * 0.41, e = Math.abs(u - 0.5) * 2; return [x * (1 - 0.06 * v), 0.445 + 0.02 * e * e - 0.012 * Math.sin(v * 3.1) - (v > 0.82 ? ((v - 0.82) * 5.5) ** 2 * 0.035 : 0), z]; }, 6, 6, 0.012, { color: c });
  shell(p, (u, v) => { const e = (u - 0.5) * 2; return [e * 0.2 * (1 - 0.12 * v * v), 0.53 + v * 0.35, 0.235 + v * 0.05 - e * e * 0.035]; }, 6, 4, 0.012, { color: c });
  const s = { color: '#8b8e8f', n: 6 };
  for (const x of [-0.175, 0.175]) { tube(p, [[x * 1.06, 0.01, 0.23], [x, 0.42, 0.18], [x, 0.44, 0.0], [x, 0.42, -0.15], [x * 1.06, 0.01, -0.2]], 0.0105, { ...s, seg: 14 }); tube(p, [[x, 0.42, 0.12], [x * 0.95, 0.47, 0.235], [x * 0.9, 0.8, 0.285]], 0.0095, { ...s, seg: 6 }); for (const z of [0.23, -0.2]) p.rod([x * 1.06, 0, z], [x * 1.06, 0.03, z], 0.015, { color: '#1c1c1c', n: 6 }); }
  p.rod([-0.175, 0.415, -0.12], [0.175, 0.415, -0.12], 0.008, s); p.rod([-0.175, 0.415, 0.14], [0.175, 0.415, 0.14], 0.008, s);
}
/** Student desk, 0.72 x 0.52, student on the +z side. */
export function desk(g: Get, art: Art, seed: number) {
  const m = g('metal'), w = g('wood'), p = g('paint'), a = g('atlas'), d = dice(seed), f = { color: '#7f8384', n: 6 };
  rbox(w, -0.36, 0.715, -0.26, 0.36, 0.74, 0.26, { color: '#b98e58', grain: 0, r: 0.008 }); rbox(p, -0.363, 0.718, -0.263, 0.363, 0.733, 0.263, { color: '#6a5138', r: 0.005 }); p.quad([-0.28, 0.7412, -0.2], [0.5, 0, 0], [0, 0, -0.018], { color: '#5f452a', seg: 9 });
  for (const s of [-1, 1]) { tube(m, [[s * 0.34, 0.012, -0.25], [s * 0.31, 0.68, -0.2]], 0.0125, { ...f, smooth: false }); tube(m, [[s * 0.34, 0.012, 0.25], [s * 0.31, 0.68, 0.2]], 0.0125, { ...f, smooth: false }); m.rod([s * 0.322, 0.4, -0.215], [s * 0.322, 0.4, 0.215], 0.009, f); for (const z of [-0.25, 0.25]) m.rod([s * 0.34, 0, z], [s * 0.34, 0.03, z], 0.017, { color: '#1b1b1b', n: 6 }); rbox(m, s * 0.31 - 0.012, 0.685, -0.22, s * 0.31 + 0.012, 0.714, 0.22, { color: '#74787a' }); }
  for (let i = 0; i <= 8; i++) { const z = -0.2 + i * 0.045; tube(m, [[-0.29, 0.7, z], [-0.28, 0.56, z], [0.28, 0.56, z], [0.29, 0.7, z]], 0.0035, { color: '#686c6e', n: 4, smooth: false }); } for (const x of [-0.15, 0.15]) m.rod([x, 0.557, -0.2], [x, 0.557, 0.16], 0.003, { color: '#686c6e', n: 4 });
  let y = 0.565; for (let i = 0; i < 2 + seed % 2; i++) { const h = d.r(0.02, 0.035), x = d.r(-0.12, 0.05), c = d.pick(['#6d2f28', '#2c4a5a', '#4a5a34', '#7a6231', '#46324e']); rbox(p, x - 0.1, y, -0.15, x + 0.1, y + h, 0.12, { color: c, r: 0.004 }); rbox(p, x - 0.096, y + 0.004, -0.146, x + 0.103, y + h - 0.004, 0.123, { color: '#d9d0ba', r: 0.001 }); y += h; }
  if (d.chance(0.6)) { const q = count(a); a.quad([-0.07, 0, 0.07], [0.14, 0, 0], [0, 0, -0.14], { uv: art(d.pick(['carve0', 'carve1'])), seg: 9 }); xform(a, q, m4(d.r(-0.2, 0.2), 0.7415, d.r(-0.05, 0.14), 0, d.r(-0.8, 0.8))); }
}
export function globe(g: Get, art: Art) { const m = g('metal'); lathe(m, [[0.09, 0], [0.085, 0.015], [0.02, 0.025], [0.012, 0.08]], 0, 0, 0, { color: '#6a4a22' }); g('atlas').geo(new THREE.SphereGeometry(0.13, 20, 14), new THREE.Matrix4().multiplyMatrices(m4(0, 0.23, 0, 0, 0.6, 0.4), new THREE.Matrix4()), { color: '#fff' }); const a = g('atlas'), u = art('world'), n = count(a), k = 21 * 15; for (let i = n - k; i < n; i++) { a.uv[i * 2] = u[0] + (u[2] - u[0]) * a.uv[i * 2]; a.uv[i * 2 + 1] = u[1] + (u[3] - u[1]) * a.uv[i * 2 + 1]; } tube(m, Array.from({ length: 9 }, (_, i) => { const t = -1.2 + i / 8 * 3.14; return [Math.cos(t + 0.4) * 0.148, 0.23 + Math.sin(t + 0.4) * 0.148, 0] as RGB; }), 0.006, { color: '#b8923e', n: 5, seg: 16 }); }

// --------------------------------------------------------------- library
/** A bay of real books standing on y = 0 between x0 and x1; fronts near z = depth. */
export function bookRow(g: Get, art: Art, x0: number, x1: number, h: number, depth: number, seed: number, sam = false) {
  const a = g('atlas'), d = dice(seed), u = art('spines'), us = art('spineSam'); let x = x0 + 0.005;
  const cell = (u[2] - u[0]) / 32, page = art('pages');
  while (x < x1 - 0.02) {
    if (!sam && d.chance(0.045)) { x += d.r(0.05, 0.16); continue; }
    if (!sam && d.chance(0.03)) { // a short stack lying flat
      let y = 0; const w = Math.min(0.2, x1 - x - 0.01); if (w > 0.12) { for (let i = 0; i < 3; i++) { const t = d.r(0.022, 0.04), n = Math.floor(d.f() * 32); const z = depth - d.r(0.005, 0.03); a.quad([x, y, z], [w, 0, 0], [0, t, 0], { uv: [u[0] + cell * (n + 0.1), u[1], u[0] + cell * (n + 0.35), u[3]], color: '#c9c4ba', seg: 9 }); a.quad([x, y + t, z], [w, 0, 0], [0, 0, -0.14], { uv: [u[0] + cell * (n + 0.1), u[1], u[0] + cell * (n + 0.2), u[1] + 0.002], color: '#a8a296', seg: 9 }); y += t; } x += w + 0.01; continue; } }
    const w = Math.min(sam ? 0.045 : d.r(0.018, 0.052), x1 - x - 0.004), bh = h * (sam ? 0.86 : d.r(0.66, 0.96)), lean = !sam && d.chance(0.07) ? d.r(0.08, 0.2) : 0, z = depth - (sam ? 0.012 : d.r(0.002, 0.034)), n = Math.floor(d.f() * 32), v: UV = sam ? us : [u[0] + cell * (n + 0.04), u[1], u[0] + cell * (n + 0.96), u[3]], from = count(a), k = d.r(0.78, 1.08), cc = new THREE.Color(k, k * d.r(0.94, 1), k * d.r(0.88, 1));
    if (w < 0.012) break;
    a.quad([0, 0, z], [w, 0, 0], [0, bh, 0], { uv: v, color: cc, seg: 9 }); const side: UV = [v[0], v[1], v[0] + (v[2] - v[0]) * 0.12, v[1] + (v[3] - v[1]) * 0.1];
    a.quad([0, bh - 0.004, z - 0.003], [w, 0, 0], [0, 0, -0.11], { uv: page, color: '#b8ad94', seg: 9 }); a.quad([0, 0, z - 0.12], [0, 0, 0.12], [0, bh, 0], { uv: side, color: shade(cc, 0.6), seg: 9 }); if (lean || d.chance(0.3)) a.quad([w, 0, z], [0, 0, -0.12], [0, bh, 0], { uv: side, color: shade(cc, 0.6), seg: 9 });
    // the shelf above keeps the tops in shadow
    a.col[from * 3 + 6] *= 0.55; a.col[from * 3 + 7] *= 0.55; a.col[from * 3 + 8] *= 0.55; a.col[from * 3 + 9] *= 0.55; a.col[from * 3 + 10] *= 0.55; a.col[from * 3 + 11] *= 0.55;
    if (lean) { xform(a, from, m4(x + Math.sin(lean) * bh, 0, 0, 0, 0, lean)); x += w + Math.sin(lean) * bh; } else { xform(a, from, m4(x, 0, 0)); x += w + 0.0015; }
  }
}
export function cardCatalogue(g: Get, art: Art, w: number) {
  const wd = g('wood'), m = g('metal'), a = g('atlas'), h = 1.3, D = 0.17; rbox(wd, -w / 2, 0, 0, w / 2, 0.14, D, { color: '#4a2c16', grain: 0, skip: 'n' }); rbox(wd, -w / 2, 0.14, 0, w / 2, h, D, { color: '#5a3418', grain: 0, skip: 'n' }); rbox(wd, -w / 2 - 0.025, h, 0, w / 2 + 0.025, h + 0.035, D + 0.02, { color: '#6d4422', grain: 0, r: 0.01, skip: 'n' });
  const nx = Math.round(w / 0.19), ny = 9, cw = (w - 0.06) / nx, ch = (h - 0.2) / ny, d = dice(5);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = -w / 2 + 0.03 + i * cw, y = 0.17 + j * ch, o = d.chance(0.05) ? 0.06 : 0; rbox(wd, x + 0.005, y + 0.005, D - 0.01, x + cw - 0.005, y + ch - 0.005, D + 0.01 + o, { color: shade('#8a5a2e', d.r(0.86, 1.08)), grain: 0, r: 0.004, skip: 'n' }); face(a, x + cw / 2, y + ch * 0.62, D + 0.0112 + o, cw * 0.5, ch * 0.34, { uv: art('label') }); m.rod([x + cw / 2, y + ch * 0.25, D + 0.008 + o], [x + cw / 2, y + ch * 0.25, D + 0.03 + o], 0.008, { color: '#b8923e', n: 6 }); }
}

// --------------------------------------------------------------- science
/** Thin glass on the shared glass part. */
export function flask(g: Get, x: number, y: number, z: number, s: number, kind: 'erlen' | 'beaker' | 'round' | 'tube', liquid?: C) {
  const gl = g('glass'), p = g('paint'), prof: Record<string, [number, number][]> = { erlen: [[0.05, 0], [0.056, 0.006], [0.018, 0.1], [0.018, 0.14], [0.022, 0.145]], beaker: [[0.045, 0], [0.048, 0.006], [0.048, 0.12], [0.052, 0.125]], round: [[0.012, 0], [0.045, 0.02], [0.055, 0.055], [0.04, 0.095], [0.016, 0.11], [0.016, 0.17], [0.02, 0.175]], tube: [[0.004, 0], [0.012, 0.01], [0.012, 0.15], [0.014, 0.153]] };
  lathe(gl, prof[kind].map(q => [q[0] * s, q[1] * s]), x, y, z, { color: '#d6eeee', n: 14 });
  if (liquid) { const L: Record<string, [number, number][]> = { erlen: [[0, 0.004], [0.048, 0.006], [0.033, 0.05], [0, 0.05]], beaker: [[0, 0.004], [0.044, 0.005], [0.044, 0.07], [0, 0.07]], round: [[0, 0.004], [0.04, 0.022], [0.05, 0.055], [0, 0.055]], tube: [[0, 0.006], [0.01, 0.012], [0.01, 0.09], [0, 0.09]] }; lathe(p, L[kind].map(q => [q[0] * s, q[1] * s]), x, y, z, { color: liquid, n: 12 }); }
}
export function tap(g: Get) { const m = g('metal'), c = { color: '#c9cdcb', n: 8 }; lathe(m, [[0.03, 0], [0.028, 0.02], [0.014, 0.03]], 0, 0, 0, { color: '#b9bdbb' }); tube(m, [[0, 0.02, 0], [0, 0.26, 0], [0, 0.34, 0.05], [0, 0.34, 0.13], [0, 0.27, 0.16]], 0.011, { ...c, seg: 14 }); for (const s of [-1, 1]) { m.rod([0, 0.05, 0], [s * 0.05, 0.06, 0], 0.008, c); rbox(m, s * 0.05 - 0.012, 0.055, -0.03, s * 0.05 + 0.012, 0.068, 0.03, { color: s < 0 ? '#8a3a30' : '#35557d' }); } }
export function microscope(g: Get) { const m = g('metal'), k = { color: '#23272a', r: 0.012 }; rbox(m, -0.07, 0, -0.09, 0.07, 0.03, 0.09, k); rbox(m, -0.02, 0.03, -0.085, 0.02, 0.25, -0.045, k); rbox(m, -0.05, 0.1, -0.06, 0.05, 0.112, 0.05, { color: '#121415' }); const n = count(m); m.rod([0, 0.14, 0], [0, 0.32, 0], 0.02, { color: '#d3d0c4', n: 10 }); m.rod([0, 0.32, 0], [0, 0.38, 0], 0.016, { color: '#1b1b1b', n: 10 }); m.rod([0, 0.115, 0], [0, 0.14, 0], 0.01, { color: '#b9b9b0' }); xform(m, n, m4(0, 0.02, 0.0, -0.35)); m.rod([-0.045, 0.1, -0.065], [0.045, 0.1, -0.065], 0.017, { color: '#4a4d4e', n: 10 }); }
/** Desk-size anatomical skeleton on a stand, about 0.8 m. */
export function skeleton(g: Get) {
  const p = g('paint'), m = g('metal'), c = '#cfc5a6', b = (r = 0.008) => ({ color: c, n: 5, r }), rod = (a: RGB, q: RGB, r = 0.008) => { p.rod(a, q, r, b()); ball(p, a[0], a[1], a[2], r * 1.7, { color: c, n: 6 }); ball(p, q[0], q[1], q[2], r * 1.7, { color: c, n: 6 }); };
  rbox(m, -0.13, 0, -0.1, 0.13, 0.02, 0.1, { color: '#1d1f20' }); m.rod([0, 0.02, -0.05], [0, 0.72, -0.05], 0.006, { color: '#8d9092' });
  ball(p, 0, 0.75, 0, [0.046, 0.056, 0.055], { color: c, n: 12 }); rbox(p, -0.027, 0.683, 0.005, 0.027, 0.715, 0.05, { color: c, r: 0.01 }); for (const s of [-1, 1]) ball(p, s * 0.018, 0.75, 0.044, [0.013, 0.014, 0.012], { color: '#1a1712', n: 8 }); ball(p, 0, 0.728, 0.052, [0.006, 0.01, 0.006], { color: '#1a1712', n: 6 });
  for (let i = 0; i < 12; i++) ball(p, 0, 0.67 - i * 0.021, -0.012 - Math.sin(i * 0.3) * 0.006, 0.011, { color: c, n: 6 });
  for (let i = 0; i < 7; i++) { const y = 0.625 - i * 0.021, w = 0.045 + Math.sin((i + 1) * 0.4) * 0.024; for (const s of [-1, 1]) tube(p, [[0, y, -0.014], [s * w, y - 0.004, -0.006], [s * w * 0.95, y - 0.016, 0.03], [s * 0.01, y - 0.018, 0.047]], 0.0038, { color: c, n: 4, seg: 7 }); } rbox(p, -0.009, 0.5, 0.043, 0.009, 0.63, 0.052, { color: c });
  p.geo(new THREE.TorusGeometry(0.045, 0.014, lean ? 3 : 6, lean ? 8 : 14), m4(0, 0.4, 0, 1.2), { color: c }); for (const s of [-1, 1]) { rod([0, 0.64, 0.02], [s * 0.085, 0.645, 0], 0.005); rod([s * 0.085, 0.64, 0], [s * 0.105, 0.5, 0.0]); rod([s * 0.105, 0.5, 0], [s * 0.115, 0.375, 0.02], 0.006); for (let f = 0; f < 4; f++) p.rod([s * 0.115, 0.372, 0.02], [s * (0.106 + f * 0.007), 0.31, 0.026], 0.0028, { color: c, n: 4 }); rod([s * 0.04, 0.385, 0], [s * 0.045, 0.21, 0.01], 0.01); rod([s * 0.045, 0.21, 0.01], [s * 0.045, 0.045, 0], 0.008); rbox(p, s * 0.045 - 0.014, 0.025, -0.015, s * 0.045 + 0.014, 0.04, 0.055, { color: c }); }
}

// --------------------------------------------------------------- the thing in the walls
/** Dark roots spreading over a surface from a point, with a faint live vein in each. Local z points out of the surface. */
export function growth(g: Get, seed: number, n: number, reach: number, vein: number, k: { r?: number; arc?: [number, number]; from?: number; floor?: number } = {}) {
  const m = g('metal'), p = g('paint'), d = dice(seed), R0 = k.r ?? 0.045, [a0, a1] = k.arc ?? [0, 6.283];
  const root = (x: number, y: number, a: number, len: number, r: number, depth: number) => {
    const pts: RGB[] = [[x, y, r * 0.5]], steps = 5 + Math.round(len * 3); let A0 = a; const marks: [number, number, number][] = [];
    for (let i = 1; i <= steps; i++) { A0 += d.r(-0.42, 0.42); const s = len / steps; x += Math.cos(A0) * s; y += Math.sin(A0) * s; if (k.floor !== undefined && y < k.floor + 0.02) { y = k.floor + 0.02; A0 = -A0 * 0.4; } pts.push([x, y, r * (1 - i / steps) * d.r(0.2, 1.5) + 0.004]); marks.push([x, y, A0]); }
    const rr = (t: number) => r * 1.3 * (1 - t) ** 0.72 * Math.min(1, 0.25 + t * 9) * (1 + 0.2 * Math.sin(t * 19 + seed)) + 0.003, seg = Math.round(steps * (r > 0.03 ? 1.8 : 1.3));
    tube(m, pts, rr, { color: d.pick(['#15131a', '#1a161c', '#110f16']), n: r > 0.03 ? 6 : r > 0.014 ? 5 : 3, seg });
    if (r > 0.018) tube(p, pts.map((q, i) => [q[0], q[1], q[2] + r * 1.3 * (1 - i / steps) ** 0.72 * 0.96] as RGB), t => 0.009 * (1 - t) + 0.0015, { emit: vein, n: 3, seg });
    if (depth > 0) for (let i = 0; i < 2; i++) { const b = marks[Math.floor(d.r(0.15, 0.8) * marks.length)]; root(b[0], b[1], b[2] + d.pick([-1, 1]) * d.r(0.5, 1.2), len * d.r(0.3, 0.55), r * d.r(0.35, 0.55), depth - 1); }
  };
  for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * (i + d.r(0.1, 0.9)) / n, f = k.from ?? 0; root(Math.cos(a) * f, Math.sin(a) * f, a, reach * d.r(0.55, 1), R0 * d.r(0.6, 1), 1); }
  for (let i = 0; i < n; i++) { const a = d.r(a0, a1), q = (k.from ?? 0) + d.r(0.02, reach * 0.4), s = d.r(0.015, 0.05); ball(m, Math.cos(a) * q, Math.sin(a) * q, s * 0.2, [s, s * d.r(0.8, 1.3), s * 0.8], { color: '#191520', n: 6 }); }
}
export function clothBanner(g: Get, art: Art, name: string, w: number, h: number, seed: number) { const d = dice(seed), ph = d.r(0, 6); shell(g('atlas'), (u, v) => [(u - 0.5) * w * (1 - 0.015 * (1 - v)), -(1 - v) * h + Math.sin(u * 9 + ph) * 0.012 * (1 - v), 0.075 + Math.sin(u * 7 + ph) * 0.05 * (1.15 - v)], 14, 4, 0.004, { uv: art(name) }); const m = g('metal'); m.rod([-w / 2 - 0.08, 0.01, 0.05], [w / 2 + 0.08, 0.01, 0.05], 0.018, { color: '#9a7a35' }); }
/** Basketball backboard, rim and net. */
export function hoop(g: Get) {
  const p = g('paint'), m = g('metal'); rbox(p, -0.92, 0, 0.3, 0.92, 1.1, 0.34, { color: '#cfcabb', r: 0.012 }); for (const [x0, y0, x1, y1] of [[-0.31, 0.12, 0.31, 0.165], [-0.31, 0.53, 0.31, 0.575], [-0.31, 0.12, -0.265, 0.575], [0.265, 0.12, 0.31, 0.575], [-0.9, 0.02, 0.9, 0.06], [-0.9, 1.04, 0.9, 1.08], [-0.9, 0.02, -0.86, 1.08], [0.86, 0.02, 0.9, 1.08]]) face(p, (x0 + x1) / 2, (y0 + y1) / 2, 0.342, x1 - x0, y1 - y0, { color: '#7c2418' });
  for (const s of [-1, 1]) { m.rod([s * 0.7, 0.9, 0], [s * 0.6, 0.8, 0.3], 0.025, { color: '#3a3d3f' }); m.rod([s * 0.7, 0.2, 0], [s * 0.6, 0.3, 0.3], 0.025, { color: '#3a3d3f' }); } rbox(m, -0.08, 0.04, 0.34, 0.08, 0.14, 0.38, { color: '#b2441c' });
  m.geo(new THREE.TorusGeometry(0.228, 0.01, lean ? 3 : 8, lean ? 14 : 28), m4(0, 0.1, 0.62, Math.PI / 2), { color: '#b2441c' }); for (let i = 0; i < 12; i++) for (const s of [-1, 1]) { const f = (t: number): RGB => { const a = i / 12 * 6.283 + s * t * 0.9, r = 0.222 - 0.1 * t ** 0.7; return [Math.cos(a) * r, 0.1 - t * 0.42, 0.62 + Math.sin(a) * r]; }; tube(p, [f(0), f(0.33), f(0.66), f(1)], 0.004, { color: '#d8d2c2', n: 3, smooth: false }); }
}

// --------------------------------------------------------------- doors
/** One leaf, hinged at x = 0 and running to s*w. Same face on both sides. */
export function doorLeaf(g: Get, art: Art, s: 1 | -1, w: number, h: number, c: C, bar = true) {
  const m = g('metal'), a = g('atlas'), T = 0.022, X = (x0: number, x1: number): [number, number] => s > 0 ? [x0, x1] : [-x1, -x0], box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, k: Box3 = {}) => { const [p, q] = X(x0, x1); rbox(m, p, y0, z0, q, y1, z1, { color: c, r: 0.004, ...k }); };
  const g0 = w * 0.5 - 0.13, g1 = w * 0.5 + 0.17, y0 = 1.18, y1 = 1.98;
  box(0, 0.012, -T, w, y0, T); box(0, y1, -T, w, h, T); box(0, y0, -T, g0, y1, T); box(g1, y0, -T, w, y1, T);
  for (const q of [-1, 1]) {
    const Z = (z: number) => q * z, zb = (x0: number, yy0: number, d0: number, x1: number, yy1: number, d1: number, k: Box3 = {}) => box(x0, yy0, Math.min(Z(d0), Z(d1)), x1, yy1, Math.max(Z(d0), Z(d1)), k), sk = q > 0 ? 'n' : 's';
    const [u0, u1] = X(g0, g1); a.quad(q > 0 ? [u0, y0, 0.006] : [u1, y0, -0.006], [q * (u1 - u0), 0, 0], [0, y1 - y0, 0], { uv: art('wire'), seg: 9 });
    for (const [x0, yy0, x1, yy1] of [[g0 - 0.03, y0 - 0.03, g1 + 0.03, y0 + 0.008], [g0 - 0.03, y1 - 0.008, g1 + 0.03, y1 + 0.03], [g0 - 0.03, y0, g0 + 0.008, y1], [g1 - 0.008, y0, g1 + 0.03, y1]]) zb(x0, yy0, T - 0.012, x1, yy1, T + 0.008, { color: shade(c, 0.62), skip: sk });
    zb(0.05, 0.05, T - 0.002, w - 0.05, 0.27, T + 0.003, { color: '#8f8d86', r: 0.002, skip: sk }); for (const x of [0.07, w / 2, w - 0.07]) for (const y of [0.075, 0.245]) { const sx = s * x; m.rod([sx, y, Z(T)], [sx, y, Z(T + 0.006)], 0.007, { color: '#6f6d66', n: 6 }); }
    if (bar) { zb(0.09, 0.985, T, 0.17, 1.06, T + 0.05, { color: '#5b5d5e', r: 0.01, skip: sk }); zb(w - 0.17, 0.985, T, w - 0.07, 1.06, T + 0.05, { color: '#5b5d5e', r: 0.01, skip: sk }); m.rod([s * 0.12, 1.022, Z(T + 0.052)], [s * (w - 0.11), 1.022, Z(T + 0.052)], 0.019, { color: '#b2b0a8', n: 10 }); }
    else { zb(w - 0.12, 0.93, T, w - 0.04, 1.13, T + 0.006, { color: '#9a937e', r: 0.003, skip: sk }); m.rod([s * (w - 0.08), 1.03, Z(T)], [s * (w - 0.08), 1.03, Z(T + 0.05)], 0.011, { color: '#a8a08a', n: 8 }); ball(m, s * (w - 0.08), 1.03, Z(T + 0.062), [0.03, 0.03, 0.022], { color: '#b3a988', n: 10 }); }
  }
  box(0.04, h - 0.13, T, 0.34, h - 0.065, T + 0.05, { color: '#77766e', r: 0.008 }); m.rod([s * 0.3, h - 0.06, T + 0.03], [s * 0.42, h - 0.045, T + 0.1], 0.008, { color: '#5f5e57', n: 5 }); m.rod([s * 0.42, h - 0.045, T + 0.1], [s * 0.16, h - 0.03, T + 0.03], 0.008, { color: '#5f5e57', n: 5 });
  for (const y of [0.25, h / 2, h - 0.25]) m.rod([0, y - 0.05, T + 0.004], [0, y + 0.05, T + 0.004], 0.011, { color: '#84827a', n: 8 });
}
export function teacherDesk(g: Get, x0: number, z0: number, x1: number, z1: number) {
  const w = g('wood'), m = g('metal'), c = '#7a4f2e'; rbox(w, x0 - 0.02, 0.735, z0 - 0.02, x1 + 0.02, 0.78, z1 + 0.02, { color: '#8a5a34', grain: 0, r: 0.012 });
  for (const [a, b] of [[x0 + 0.05, x0 + 0.52], [x1 - 0.52, x1 - 0.05]]) { rbox(w, a, 0.06, z0 + 0.05, b, 0.735, z1 - 0.05, { color: shade(c, 0.85) }); rbox(w, a + 0.02, 0, z0 + 0.08, b - 0.02, 0.07, z1 - 0.08, { color: '#2a1a0e' }); for (let i = 0; i < 3; i++) { const y = 0.09 + i * 0.215; rbox(w, a + 0.02, y, z0 + 0.03, b - 0.02, y + 0.2, z0 + 0.055, { color: c, grain: 0 }); tube(m, [[(a + b) / 2 - 0.06, y + 0.12, z0 + 0.03], [(a + b) / 2 - 0.055, y + 0.12, z0 + 0.005], [(a + b) / 2 + 0.055, y + 0.12, z0 + 0.005], [(a + b) / 2 + 0.06, y + 0.12, z0 + 0.03]], 0.005, { color: '#a48a52', n: 5, seg: 8 }); } }
  rbox(w, x0 + 0.5, 0.2, z1 - 0.12, x1 - 0.5, 0.735, z1 - 0.09, { color: shade(c, 0.8), grain: 0 }); for (const [a, b] of [[x0 + 0.1, x0 + 0.47], [x1 - 0.47, x1 - 0.1]]) rbox(w, a, 0.13, z1 - 0.06, b, 0.68, z1 - 0.035, { color: shade(c, 0.95) });
}
/** A stack of worn hardbacks. */
export function stack(g: Get, n: number, seed: number) { const p = g('paint'), d = dice(seed); let y = 0; for (let i = 0; i < n; i++) { const h = d.r(0.022, 0.04), w = d.r(0.2, 0.26), l = w * 1.35, k = count(p); rbox(p, -w / 2, 0, -l / 2, w / 2, h, l / 2, { color: d.pick(['#6a3029', '#31475a', '#55613e', '#8a7040', '#4b3a55', '#3a3733']), r: 0.004 }); rbox(p, -w / 2 + 0.008, 0.004, -l / 2 + 0.006, w / 2 + 0.003, h - 0.004, l / 2 - 0.006 + 0.008, { color: '#cfc5aa', r: 0.001 }); xform(p, k, m4(d.r(-0.01, 0.01), y, d.r(-0.01, 0.01), 0, d.r(-0.25, 0.25))); y += h; } }
export function mug(g: Get, c: C) { const p = g('paint'); lathe(p, [[0, 0.004], [0.036, 0.004], [0.04, 0.01], [0.041, 0.095], [0.036, 0.095], [0.035, 0.03], [0, 0.028]], 0, 0, 0, { color: c, n: 14 }); tube(p, [[0.04, 0.075, 0], [0.068, 0.07, 0], [0.068, 0.035, 0], [0.04, 0.03, 0]], 0.006, { color: c, n: 5, seg: 9 }); }
export function bin(g: Get) { const m = g('metal'); lathe(m, [[0, 0.01], [0.13, 0.01], [0.135, 0], [0.165, 0.36], [0.172, 0.365], [0.16, 0.36], [0.13, 0.02]], 0, 0, 0, { color: '#4b5050', n: 18 }); const p = g('paint'), d = dice(3); for (let i = 0; i < 5; i++) ball(p, d.r(-0.07, 0.07), d.r(0.24, 0.33), d.r(-0.07, 0.07), d.r(0.035, 0.055), { color: d.pick(['#d8d0bb', '#cfc9ba', '#dcd6c6']), n: 5 }); }
export function projector(g: Get, emit: number) { const m = g('metal'); rbox(m, -0.2, -0.09, -0.25, 0.2, 0.09, 0.25, { color: '#2c2d2f', r: 0.02 }); for (let i = 0; i < 7; i++) for (const s of [-1, 1]) m.quad(s > 0 ? [0.2015, -0.04, 0.14 - i * 0.035] : [-0.2015, -0.04, 0.12 - i * 0.035], [0, 0, s > 0 ? -0.02 : 0.02], [0, 0.08, 0], { color: '#0b0b0c', seg: 9 }); m.rod([0, -0.03, -0.25], [0, -0.03, -0.31], 0.055, { color: '#17181a', n: 16 }); m.rod([0, -0.03, -0.3], [0, -0.03, -0.316], 0.045, { emit, n: 16 }); for (const x of [-0.12, 0.12]) m.rod([x, 0.09, 0.05], [x * 0.4, 0.4, 0.05], 0.01, { color: '#6c6d6b', n: 6 }); rbox(m, -0.09, 0.38, -0.04, 0.09, 0.42, 0.14, { color: '#6c6d6b' }); }
/** Louvred blind, drawn up most of the way; `tilt` leaves one end hanging low. */
export function blind(g: Get, w: number, drop: number, tilt: number) { const m = g('metal'), n = Math.round(drop / 0.022); rbox(m, -w / 2, -0.03, -0.02, w / 2, 0, 0.025, { color: '#b8b19c' }); for (let i = 0; i < n; i++) { const y = -0.04 - i * 0.022, k = tilt * i / n; m.quad([-w / 2, y - k, 0.018], [w, k * 2, 0], [0, 0.012, -0.034], { color: i % 5 === 3 ? '#a29a84' : '#b9b19b', seg: 9 }); m.quad([w / 2, y + k, 0.018], [-w, -k * 2, 0], [0, 0.012, -0.034], { color: '#8d8673', seg: 9 }); } const y = -0.05 - n * 0.022; tube(m, [[-w / 2, y - tilt, 0], [w / 2, y + tilt, 0]], 0.011, { color: '#a8a08a', n: 5, smooth: false }); m.rod([w / 2 - 0.12, 0, 0.03], [w / 2 - 0.12, -drop - 0.5, 0.03], 0.0025, { color: '#c9c2ae', n: 4 }); }

// --------------------------------------------------------------- A/V
/** Open-reel tape machine seen from +z; reels are separate. */
export function recorder(g: Get, leds: (number | undefined)[]) {
  const m = g('metal'), w = g('wood'), p = g('paint'); for (const s of [-1, 1]) rbox(w, s * 0.565 - 0.02, 0, -0.29, s * 0.565 + 0.02, 0.36, 0.33, { color: '#6b4528', r: 0.01 }); rbox(m, -0.55, 0, -0.28, 0.55, 0.11, 0.3, { color: '#5d6560', r: 0.01 }); rbox(m, -0.545, 0.05, -0.27, 0.545, 0.33, -0.2, { color: '#3e4541' });
  let n = count(m); rbox(m, -0.54, -0.03, -0.26, 0.54, 0.02, 0.26, { color: '#a3a294', r: 0.008 }); rbox(m, -0.09, 0.02, 0.02, 0.09, 0.055, 0.13, { color: '#2b2d2c', r: 0.01 }); for (const x of [-0.13, 0.13, 0.19]) m.rod([x, 0.02, 0.07], [x, 0.07, 0.07], 0.012, { color: '#d2d2cc', n: 10 }); for (const x of [-0.42, 0.42]) m.rod([x, 0.02, 0.2], [x, 0.045, 0.2], 0.028, { color: '#1f2120', n: 14 }); xform(m, n, m4(0, 0.2, 0, 0.67));
  for (let i = 0; i < 6; i++) rbox(p, -0.42 + i * 0.075, 0.035, 0.3, -0.36 + i * 0.075, 0.075, 0.325, { color: i === 2 ? '#8c2a20' : '#d3cdb8', r: 0.004 }); leds.forEach((e, i) => m.rod([0.12 + i * 0.07, 0.055, 0.298], [0.12 + i * 0.07, 0.055, 0.31], 0.012, { emit: e, color: '#22201d', n: 8 }));
  n = count(p); for (const s of [-1, 1]) { rbox(p, s * 0.42 - 0.055, 0.035, 0.298, s * 0.42 + 0.055, 0.09, 0.306, { color: '#d8cfa8', r: 0.002 }); p.quad([s * 0.42 - 0.02, 0.045, 0.3075], [0.004, 0, 0], [0.022, 0.034, 0], { color: '#1a1a1a', seg: 9 }); }
}
export function rack(g: Get, art: Art, led: number, L: number) { // front faces -x, along z from 0 to L
  const m = g('metal'), a = g('atlas'), d = dice(9); rbox(m, 0.01, 0, 0, 0.75, 2.1, L, { color: '#25272a', r: 0.012 }); const n = Math.round(L / 0.72), u = L / n;
  for (let i = 0; i < n; i++) { for (let y = 0; y < 2; y++) a.quad([-0.004, 0.16 + y * 0.96, i * u + 0.06], [0, 0, u - 0.12], [0, 0.9, 0], { uv: art('rack0'), emit: led, seg: 9 }); for (const q of [0.02, u - 0.05]) rbox(m, -0.03, 0.08, i * u + q, 0.01, 2.06, i * u + q + 0.03, { color: '#3a3d40' }); for (let y = 0.3; y < 1.9; y += 0.42) tube(m, [[-0.005, y, i * u + 0.1], [-0.045, y, i * u + 0.1], [-0.045, y + 0.1, i * u + 0.1], [-0.005, y + 0.1, i * u + 0.1]], 0.006, { color: '#8a8c8c', n: 5, seg: 8 }); }
  for (let i = 0; i < 7; i++) { const z0 = d.r(0.1, L - 0.1), z1 = d.r(0.1, L - 0.1), y0 = d.r(0.4, 1.9), y1 = d.r(0.2, 1.5); tube(m, [[-0.008, y0, z0], [-0.09, (y0 + y1) / 2 - 0.12, (z0 + z1) / 2], [-0.008, y1, z1]], 0.007, { color: d.pick(['#141414', '#5a1f1a', '#1f3550', '#6a5a20']), n: 5, seg: 12 }); }
}
export function swingArmLamp(g: Get, emit: number, c: C) { const m = g('metal'); lathe(m, [[0.05, 0.09], [0.19, 0], [0.238, -0.07], [0.245, -0.07], [0.2, 0.01], [0.06, 0.1], [0.045, 0.12], [0.03, 0.14]], 0, 0, 0, { color: c, n: 22 }); m.rod([0, 0.13, 0], [0, 0.2, 0], 0.022, { color: '#2b2b2b' }); ball(m, 0, 0.0, 0, 0.06, { emit, n: 12 }); }

// --------------------------------------------------------------- gym
/** 1.75 m of folded bleacher, 1 m deep in x (0..1), length along z. */
export function bleacher(g: Get, L: number, H: number, D: number) {
  const w = g('wood'), m = g('metal'); rbox(m, 0.12, 0, 0.02, D - 0.12, H - 0.06, L - 0.02, { color: '#1d1a18', r: 0.01 }); const n = 7, h = (H - 0.1) / n;
  for (let i = 0; i < n; i++) { const y = 0.09 + i * h; for (const [a, b] of [[0, 0.16], [D - 0.16, D]]) { rbox(w, a, y + h * 0.42, 0.004, b, y + h * 0.42 + 0.045, L - 0.004, { color: shade('#a87a48', 0.9 + (i * 5 % 3) * 0.06), grain: 2, r: 0.008 }); rbox(w, a + (a ? 0 : 0.05), y + 0.012, 0.01, b - (a ? 0.05 : 0), y + h * 0.42 - 0.02, L - 0.01, { color: shade('#8a5f36', 0.86 + (i * 3 % 4) * 0.05), grain: 2, r: 0.006 }); } }
  rbox(w, 0, H - 0.05, 0.004, D, H, L - 0.004, { color: '#a07444', grain: 2, r: 0.01 }); for (const x of [-0.008, D - 0.02]) rbox(m, x, 0.02, L / 2 - 0.03, x + 0.028, H - 0.08, L / 2 + 0.03, { color: '#4b1b17' }); for (const x of [0.05, D - 0.05]) for (const z of [0.18, L - 0.18]) m.rod([x, 0.04, z - 0.02], [x, 0.04, z + 0.02], 0.04, { color: '#161616', n: 10 });
}
/** Steel roof truss from z0 to z1 at height y. */
export function truss(p: Part, x: number, z0: number, z1: number, y: number, c: C) {
  const n = Math.round((z1 - z0) / 1.3), u = (z1 - z0) / n; for (const s of [-0.045, 0.045]) { p.box(x + s - 0.03, y, z0, x + s + 0.03, y + 0.012, z1, { color: c, seg: 9 }); p.box(x + s - 0.006, y, z0, x + s + 0.006, y + 0.06, z1, { color: c, seg: 9, faces: 'ew' }); p.box(x + s - 0.03, y + 0.42, z0, x + s + 0.03, y + 0.432, z1, { color: c, seg: 9, faces: 'ewb' }); }
  for (let i = 0; i < n; i++) { const z = z0 + i * u; p.rod([x, y + 0.03, z], [x, y + 0.42, z + u / 2], 0.017, { color: c, n: 5 }); p.rod([x, y + 0.42, z + u / 2], [x, y + 0.03, z + u], 0.017, { color: c, n: 5 }); }
}
export function highBay(g: Get, emit: number, drop: number) { const m = g('metal'); m.rod([0, 0.3, 0], [0, 0.3 + drop, 0], 0.012, { color: '#2a2a2a', n: 5 }); lathe(m, [[0.19, 0.04], [0.41, -0.155], [0.42, -0.17], [0.4, -0.16], [0.2, 0.05], [0.14, 0.08], [0.11, 0.12], [0.1, 0.3]], 0, 0, 0, { color: '#59625c', n: 20 }); m.geo(new THREE.CircleGeometry(0.385, 20), m4(0, -0.13, 0, Math.PI / 2), { emit }); for (const r of [0.2, 0.41]) m.geo(new THREE.TorusGeometry(r, 0.005, lean ? 3 : 3, lean ? 9 : 18), m4(0, -0.2, 0, Math.PI / 2), { color: '#444a46' }); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI; m.rod([Math.cos(a) * 0.41, -0.2, Math.sin(a) * 0.41], [-Math.cos(a) * 0.41, -0.2, -Math.sin(a) * 0.41], 0.004, { color: '#444a46', n: 4 }); } }
export function wallPad(g: Get, w: number, h: number, c: C) { rbox(g('paint'), -w / 2 + 0.006, 0.12, 0, w / 2 - 0.006, 0.12 + h, 0.055, { color: c, r: 0.022, skip: 'n' }); }
export function ballProp(g: Get, r: number, c: C) { ball(g('paint'), 0, r, 0, r, { color: c, n: 18 }); for (const q of [m4(0, r, 0), m4(0, r, 0, Math.PI / 2), m4(0, r, 0, 0, Math.PI / 2)]) g('paint').geo(new THREE.TorusGeometry(r, 0.003, lean ? 3 : 4, lean ? 14 : 28), q, { color: '#1c1410' }); }
export function coat(g: Get, c: C, seed: number, L = 0.95) { // hangs from the origin, front towards +z
  const p = g('paint'), d = dice(seed), f = d.r(0, 6); shell(p, (u, v) => { const a = (u - 0.5) * Math.PI * 1.05, y = -v * L, w = 0.09 + 0.13 * Math.min(1, v * 5) + v * 0.05, z = 0.035 + 0.055 * Math.min(1, v * 6) + v * 0.02; return [Math.sin(a) * w * (1 + 0.05 * Math.sin(v * 9 + f)), y, Math.cos(a) * z * (1 + 0.28 * Math.sin(u * 19 + f) * v) + 0.01]; }, 22, 9, 0.006, { color: c });
  for (const s of [-1, 1]) tube(p, [[s * 0.13, -0.1, 0.05], [s * 0.22, -0.28, 0.06], [s * 0.245, -0.62, 0.075]], t => 0.055 - t * 0.012, { color: shade(c, 0.88), n: 9, seg: 9 }); p.quad([-0.004, -L * 0.96, 0.128], [0.008, 0, 0], [0, L * 0.8, -0.05], { color: shade(c, 0.35), seg: 9 }); tube(p, [[-0.07, -0.02, 0.03], [0, -0.05, 0.085], [0.07, -0.02, 0.03]], 0.018, { color: shade(c, 0.7), n: 6, seg: 8 }); g('metal').rod([0, 0.03, -0.01], [0, 0.0, 0.05], 0.007, { color: '#9a8a5a' });
}
