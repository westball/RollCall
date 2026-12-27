/** Kit, June and Sam: mesh, skeleton, pose and faces. characters.ts and outro.ts decide what they do. */
import * as THREE from 'three';
import { detailMaterial, SURF, type Quality } from './detail.ts';
import { curve, ears, endRound, eyeAt, eyes, FacePainter, FACES, handMesh, head, headAt, lock, shoe, V, type Face } from './people.ts';
import { clamp01, mix, mixHex, noise3, Rig, RigBuilder, smooth, wob, type BoneRef, type Knot, type Ring } from './rig.ts';
import { BACK, DOWN, footAt, FWD, outline, reachHip, SIDES, UP } from './vale.ts';

const TAU = Math.PI * 2;
export interface KidLook { height: number; skin: number; top: number; trim: number; pants: number; shoe: number; hair: number; style: 'mess' | 'puffs' | 'bob'; hood?: boolean; skirt?: number; pack?: number; stripe?: number; freckles?: boolean; glasses?: boolean }
export const KIT: KidLook = { height: 1.0, skin: FACES.kit.skin, top: 0x86392c, trim: 0xd9ccb4, pants: 0x3c4f6e, shoe: 0xd8d2c4, hair: 0x7a3d1e, style: 'mess', hood: true, freckles: true };
export const JUNE: KidLook = { height: 1.04, skin: FACES.june.skin, top: 0x2c625c, trim: 0xc99b3f, pants: 0x332c3c, shoe: 0x9a6a34, hair: 0x1d1514, style: 'puffs', skirt: 0x98723a, stripe: 0xd8cfb8, glasses: true };
export const SAM: KidLook = { height: 1.02, skin: FACES.sam.skin, top: 0x494460, trim: 0xb9b2c8, pants: 0x34393c, shoe: 0x803632, hair: 0x2a1c16, style: 'bob', pack: 0x3c6146 };
const faceOf = (o: KidLook): Face => FACES[o.style === 'mess' ? 'kit' : o.style === 'puffs' ? 'june' : 'sam'];

const maps = new Map<string, THREE.Texture>();
/** A student's material: cloth, skin and a painted face in one draw. */
export function kidMaterial(o: KidLook, quality: Quality = 'high') { let t = maps.get(o.style); if (!t) maps.set(o.style, t = new FacePainter(faceOf(o)).face().texture()); return detailMaterial({ map: t }, quality); }

interface KidMesh { r: RigBuilder; body: THREE.BufferGeometry }
const built = new Map<string, KidMesh>();
function kidMesh(o: KidLook, quality: Quality): KidMesh { const k = o.style + quality; let m = built.get(k); if (!m) built.set(k, m = buildKid(o, quality === 'high' ? 0.62 : quality === 'standard' ? 0.55 : 0.42)); return m; }

const HC = V(0, 1.352, -0.006);
function buildKid(o: KidLook, q: number): KidMesh {
  const r = new RigBuilder(), F = faceOf(o), p = V(), n = (k: number, min = 4) => Math.max(min, Math.round(k * q)), dark = (c: number, t = 0.4) => mixHex(c, 0x0c0a10, t);
  r.bone('root', null, 0, 0, 0).bone('pelvis', 'root', 0, 0.78, 0).bone('chest', 'pelvis', 0, 0.96, 0).bone('neck', 'chest', 0, 1.19, 0.005).bone('head', 'neck', 0, 1.255, 0).bone('jaw', 'head', 0, HC.y - 0.03, 0.0).bone('hair', 'head', 0, HC.y + 0.03, 0.02);
  for (const [s, k] of SIDES) {
    const e = eyeAt(F, HC, k); for (const m of ['ey', 'lu', 'll']) r.bone(m + s, 'head', e.x, e.y, e.z); r.bone('br' + s, 'head', k * 0.022, e.y + 0.02, e.z).bone('mo' + s, 'head', k * F.lipW * F.s, HC.y + F.eyeY - 0.0677 * F.s, -0.07);
    r.bone('th' + s, 'pelvis', k * 0.08, 0.76, 0).bone('sh' + s, 'th' + s, k * 0.08, 0.42, 0).bone('an' + s, 'sh' + s, k * 0.08, 0.075, 0).bone('ft' + s, 'an' + s, k * 0.08, 0.075, 0)
      .bone('ar' + s, 'chest', k * 0.15, 1.135, 0).bone('fo' + s, 'ar' + s, k * 0.15, 0.92, 0).bone('wr' + s, 'fo' + s, k * 0.15, 0.71, 0).bone('ha' + s, 'wr' + s, k * 0.15, 0.71, 0).bone('fi' + s, 'ha' + s, k * 0.15, 0.645, 0).bone('fj' + s, 'fi' + s, k * 0.15, 0.613, 0).bone('tb' + s, 'ha' + s, k * 0.148, 0.68, -0.028);
  }

  // ---- legs and shoes
  const denim = o.style === 'puffs' ? SURF.knit : o.style === 'bob' ? SURF.cotton : SURF.denim, slim = o.skirt ? 0.8 : 1;
  for (const [s, k] of SIDES) {
    const x = k * 0.08, T = 'th' + s, S = 'sh' + s, lg = outline([[0.81, 0.07, 0.083, 0], [0.7, 0.069, 0.077, -0.002], [0.56, 0.06, 0.066, -0.002], [0.46, 0.055, 0.061, -0.003], [0.41, 0.054, 0.059, -0.003], [0.33, 0.052, 0.058, 0.005], [0.22, 0.048, 0.054, 0.006], [0.13, 0.047, 0.053, 0.002], [0.092, 0.047, 0.054, 0]]), N = n(20, 12), rows: Ring[] = [];
    for (let i = 0; i <= N; i++) { const y = mix(0.81, 0.092, i / N); rows.push({ x, y, z: lg(y, 3), rx: lg(y, 1) * slim, rz: lg(y, 2) * slim, b: y > 0.48 ? T : y > 0.36 ? [T, S, smooth(0.48, 0.36, y)] : S }); }
    r.on(denim, 0.06).loft(rows, n(16, 10), { cap: 'none', paint: (_x, y, _z, a) => mixHex(mixHex(o.pants, 0xc8d0dc, (denim === SURF.denim ? 0.16 : 0.05) * Math.max(0, -Math.cos(a)) * smooth(0.36, 0.5, y) * smooth(0.75, 0.55, y)), 0x101018, 0.35 * Math.exp(-((Math.abs(Math.abs(a - Math.PI) - Math.PI / 2) / 0.09) ** 2)) + 0.25 * smooth(0.2, 0.1, y)), disp: (a, y) => slim < 1 ? 0.001 * Math.sin(y * 200) * smooth(0.2, 0.1, y) : 0.005 * Math.sin(y * 105 + 2.4 * Math.sin(a + k)) * (Math.exp(-(((y - 0.4) / 0.06) ** 2)) + 1.1 * smooth(0.26, 0.12, y)) + 0.004 * Math.sin(y * 90 - 3 * Math.cos(a)) * smooth(0.68, 0.8, y) + (noise3(a * 2, y * 12, 4 + k) - 0.5) * 0.006 });
    if (!o.skirt) r.on(denim, 0.06).tube(circle(x, 0.095, 0, 0.049, 0.056, n(14, 9), S, dark(o.pants, 0.15), 0.004, 0.012), 5, UP, { cap: false });
    else r.on(SURF.knit, 0.03).tube(circle(x, 0.128, 0.004, 0.037, 0.042, n(14, 9), 'an' + s, 0xcfc6b2, 0.005, 0.012), 6, UP, { cap: false }); // sock tops
    const prof = [[0, 0.024, 0.02, 0.07], [0.09, 0.033, 0.02, 0.107], [0.22, 0.034, 0.02, 0.109], [0.36, 0.034, 0.02, 0.104], [0.52, 0.04, 0.02, 0.082], [0.68, 0.0455, 0.02, 0.064], [0.83, 0.045, 0.02, 0.054], [0.94, 0.036, 0.02, 0.043], [1, 0.016, 0.022, 0.03]], boot = o.style === 'puffs';
    const at = shoe(r, x, k, 0.068, 0.225, prof, n(18, 12), n(20, 12), boot ? SURF.leather : SURF.cotton, o.shoe, 'ft' + s, (v, a) => boot ? mixHex(o.shoe, 0x2a160a, 0.5 * smooth(0.82, 1, v) + 0.2 * smooth(0.3, 0.1, v)) : v > 0.84 && Math.cos(a) > -0.6 ? 0xd8d2c4 : v < 0.12 ? dark(o.shoe, 0.35) : o.shoe);
    r.on(SURF.matte).grid(n(18, 12), 14, (u, v) => { const a = u * TAU, e = 0.5 - 0.5 * Math.cos(v * Math.PI), W = (at(e, 1) + 0.0045) * endRound(e), sn = Math.sin(a), cs = Math.cos(a), band = cs > 0.0; return r.vert(x + Math.sign(sn) * Math.abs(sn) ** 0.45 * W - k * 0.012 * smooth(0.4, 1, e), cs > 0 ? 0.0275 * Math.min(1, cs * 3) + 0.001 : 0, 0.0725 - e * 0.234, boot ? 0x2a1c12 : band ? 0xd9d4c8 : 0x8a857a, 'ft' + s); });
    r.on(SURF.matte); for (let i = 0; i < 4; i++) { const v = 0.4 + i * 0.07, y = at(v, 3), z = 0.068 - v * 0.225; r.tube([-1, -0.4, 0.4, 1].map(t => ({ p: V(x + t * 0.018, y + 0.0015 - t * t * 0.0035, z - 0.004 * (i % 2 ? t : -t)), r: 0.0022, w: 0.0034, c: boot ? 0x2a1c12 : 0xe6e2d8, b: 'ft' + s })), 5, UP); }
    r.on(SURF.cotton, 0.03).tube(circle(x, 0.108, 0.017, 0.031, 0.038, n(12, 8), 'ft' + s, dark(o.shoe, 0.25), 0.006, 0.007), 5, UP, { cap: false });
  }
  r.on(denim, 0.06).ball(0, 0.795, 0, 0.138, 0.085, 0.1, o.pants, 'pelvis', n(20, 12), n(8, 6));
  if (o.skirt) {
    const sk = outline([[0.85, 0.128, 0.094, 0], [0.8, 0.146, 0.114, 0], [0.7, 0.17, 0.146, 0], [0.6, 0.192, 0.176, 0], [0.55, 0.2, 0.186, 0]]), P = 18, wt = (x: number, y: number): BoneRef => { const l = smooth(0.82, 0.7, y), t = smooth(-0.1, 0.1, x); return l <= 0 ? 'pelvis' : [['pelvis', 1 - l * 0.92], ['thL', l * 0.92 * (1 - t)], ['thR', l * 0.92 * t]]; };
    r.on(SURF.wool, 0.05).grid(P * 4, n(9, 6), (u, v) => { const y = mix(0.85, 0.55, v), t = u * P, f = t - Math.floor(t + 1e-6), a = u * TAU, d = (f < 0.7 ? f / 0.7 : (1 - f) / 0.3) * mix(0.002, 0.013, v), x = Math.sin(a) * (sk(y, 1) + d); return r.vert(x, y, Math.cos(a) * (sk(y, 2) + d), mixHex(v > 0.86 && v < 0.94 ? 0x5a3a24 : o.skirt!, 0x2a180a, f > 0.7 ? 0.5 : 0.08), wt(x, y), u * P, y / 0.05); });
  }

  // ---- top: knitted, zipped or hooded, with a ribbed hem and folds that gather at the waist
  const bulk = o.hood ? 0.007 : o.pack ? 0.004 : 0, tp = outline([[1.206, 0.05, 0.05, 0.004], [1.192, 0.072, 0.06, 0.004], [1.17, 0.116, 0.072, 0.002], [1.142, 0.14, 0.084, 0], [1.07, 0.141, 0.097, -0.002], [0.98, 0.134, 0.096, 0], [0.88, 0.134, 0.099, 0], [0.81, 0.14, 0.104, 0], [0.785, 0.134, 0.099, 0]]), cloth = o.hood ? SURF.cotton : o.pack ? SURF.cotton : SURF.knit;
  const END = o.skirt ? 0.835 : 0.785, spine = (y: number): BoneRef => y > 1.06 ? 'chest' : y > 0.84 ? ['pelvis', 'chest', smooth(0.84, 1.06, y)] : 'pelvis';
  const topAt = (a: number, y: number, off: number, out: THREE.Vector3) => { const s = Math.sin(a), c = Math.cos(a), g = Math.exp(-(((y - 0.86) / 0.07) ** 2)), d = off + bulk * smooth(1.19, 1.12, y) + 0.005 * g * Math.sin(y * 130 + 2.6 * Math.sin(a * 2 + 0.5)) + (noise3(a * 2.4, y * 9, o.top % 7) - 0.5) * 0.009 + 0.0035 * Math.sin(a * 5 + y * 26) * smooth(1.12, 0.95, y); return out.set(Math.sign(s) * Math.abs(s) ** 0.88 * (tp(y, 1) + d), y, tp(y, 3) + Math.sign(c) * Math.abs(c) ** 0.88 * (tp(y, 2) + d)); };
  const topC = (a: number, y: number) => o.stripe && y < 1.115 && y > 0.86 && ((y - 0.86) / 0.051) % 1 < 0.42 ? o.stripe : y < END + 0.027 ? dark(o.top, 0.2) : mixHex(o.top, dark(o.top, 0.6), 0.45 * noise3(a * 3, y * 8, 3) + 0.25 * Math.exp(-(((y - 0.86) / 0.03) ** 2)));
  r.on(cloth, 0.05).grid(n(44, 24), n(28, 16), (u, v) => { const y = mix(1.206, END, v), a = u * TAU; topAt(a, y, 0, p); return r.vert(p.x, p.y, p.z, topC(a, y), spine(y), a * 0.13 / 0.05, y / 0.05); });
  r.on(SURF.knit, 0.045).tube(circle(0, END + 0.004, 0, (o.skirt ? 0.141 : 0.139) + bulk, (o.skirt ? 0.106 : 0.103) + bulk, n(36, 20), 'pelvis', dark(o.top, 0.12), 0.006, 0.018), 6, UP, { cap: false });
  const band = (y: number, off: number, a0: number, a1: number, m: number, rr: number, w: number, c: number, s: number, tile = 0.045) => r.on(s, tile).tube(Array.from({ length: m + 1 }, (_, i) => { const a = mix(a0, a1, i / m); topAt(a, y, off, p); return { p: p.clone(), r: rr, w, c, b: spine(y) }; }), 6, FWD);
  const vline = (a: number, y0: number, y1: number, m: number, rr: number, w: number, c: number, s: number) => r.on(s, 0.03).tube(Array.from({ length: m + 1 }, (_, i) => { const y = mix(y0, y1, i / m); topAt(a, y, 0.002, p); return { p: p.clone(), r: rr, w, c, b: spine(y) }; }), 5, V(Math.sin(a), 0, Math.cos(a)));
  if (o.hood) {
    // hood lying open on the shoulders, drawstrings, kangaroo pocket
    r.on(cloth, 0.05).tube(Array.from({ length: n(26, 14) + 1 }, (_, i) => { const a = mix(-2.95, 2.95, i / n(26, 14)), b = Math.cos(a / 2); return { p: V(Math.sin(a) * 0.081, 1.196 + 0.016 * Math.cos(a) - 0.02 * (1 - b), 0.014 + Math.cos(a) * 0.075), r: 0.0125 + 0.006 * b, w: 0.023 + 0.016 * b, c: mixHex(o.top, dark(o.top), 0.2 + 0.2 * Math.sin(i * 1.7)), b: 'chest' }; }), 9, V(0, 0.4, -1));
    r.loft([{ y: 1.206, z: 0.078, rx: 0.07, rz: 0.03, c: dark(o.top, 0.55), b: 'chest' }, { y: 1.19, z: 0.094, rx: 0.095, rz: 0.043, c: o.top }, { y: 1.15, z: 0.106, rx: 0.103, rz: 0.044 }, { y: 1.1, z: 0.108, rx: 0.09, rz: 0.034 }, { y: 1.055, z: 0.102, rx: 0.052, rz: 0.018 }, { y: 1.035, z: 0.098, rx: 0.018, rz: 0.008 }], n(22, 12), { disp: (a, y) => 0.006 * Math.sin(a * 5 + y * 60) });
    for (const [, k] of SIDES) r.on(SURF.cotton, 0.02).tube(curve([V(k * 0.026, 1.182, -0.078), V(k * 0.032, 1.15, -0.106), V(k * 0.029, 1.1, -0.113), V(k * 0.034, 1.045 + k * 0.012, -0.112)], 9).map((e, i, l) => ({ p: e, r: i > l.length - 3 ? 0.0036 : 0.0026, c: i > l.length - 3 ? 0x8a8a90 : o.trim, b: 'chest' })), 5, FWD);
    r.on(cloth, 0.05).grid(12, 7, (u, v) => { const y = mix(0.945, 0.822, v), W = mix(0.62, 0.98, smooth(0, 0.55, v)), a = Math.PI + (u - 0.5) * 2 * W, e = Math.min(1, Math.min(u, 1 - u, v, 1 - v) * 9); topAt(a, y, 0.001 + 0.0085 * e, p); return r.vert(p.x, p.y, p.z, mixHex(o.top, dark(o.top), 0.18 + 0.3 * (1 - e)), spine(y), u * 4, v * 2.4); });
  } else if (o.pack) {
    vline(Math.PI, 1.19, 0.8, 18, 0.002, 0.0085, dark(o.top, 0.5), SURF.cotton); vline(Math.PI, 1.188, 0.8, 18, 0.0034, 0.0032, 0x9a9aa4, SURF.metal); topAt(Math.PI, 1.12, 0.007, p); r.on(SURF.metal).box(p.x, p.y - 0.008, p.z, 0.006, 0.018, 0.002, 0xb8bcc4, 'chest');
    r.on(SURF.knit, 0.04).tube(Array.from({ length: 17 }, (_, i) => { const a = mix(-2.95, 2.95, i / 16); return { p: V(Math.sin(a) * 0.058, 1.212 + 0.01 * Math.cos(a), 0.004 + Math.cos(a) * 0.056), r: 0.0052, w: 0.017, c: dark(o.top, 0.15), b: 'chest' }; }), 7, V(0, 0, 1));
    for (const [, k] of SIDES) band(0.9, 0.003, Math.PI - k * 0.65, Math.PI - k * 1.05, 5, 0.003, 0.005, dark(o.top, 0.5), SURF.cotton);
    // backpack: body, pocket, zips, straps and a loop
    const B = (y: number, z: number, rx: number, rz: number, c = o.pack!): Ring => ({ y, z, rx, rz, c, b: 'chest', sq: 3.2 }), pk = o.pack!;
    r.on(SURF.cotton, 0.05).loft([B(1.178, 0.142, 0.06, 0.026), B(1.165, 0.15, 0.092, 0.046), B(1.12, 0.158, 0.114, 0.06), B(1.03, 0.166, 0.121, 0.071), B(0.93, 0.168, 0.122, 0.074), B(0.87, 0.162, 0.115, 0.066), B(0.845, 0.152, 0.095, 0.05, dark(pk))], n(26, 14), { disp: (a, y) => 0.004 * Math.sin(a * 4 + y * 40) + (noise3(a * 2, y * 14, 6) - 0.5) * 0.008 });
    r.loft([B(1.02, 0.233, 0.07, 0.012, mixHex(pk, 0xffffff, 0.06)), B(1.0, 0.238, 0.082, 0.02), B(0.92, 0.242, 0.086, 0.024), B(0.88, 0.236, 0.074, 0.016)], n(18, 10), { disp: a => 0.002 * Math.sin(a * 5) });
    r.on(SURF.metal).tube([-1, -0.6, 0, 0.6, 1].map(t => ({ p: V(t * 0.07, 1.012 - t * t * 0.012, 0.2535 - t * t * 0.007), r: 0.0022, w: 0.0035, c: 0x8a8c90, b: 'chest' })), 5, BACK).tube([-1, -0.7, -0.3, 0.3, 0.7, 1].map(t => ({ p: V(t * 0.11, 1.128 - t * t * 0.07 + 0.012, 0.221 - t * t * 0.03), r: 0.0022, w: 0.0035, c: 0x8a8c90, b: 'chest' })), 5, BACK);
    r.on(SURF.cotton, 0.03).tube([V(-0.03, 1.176, 0.14), V(-0.02, 1.205, 0.137), V(0.02, 1.205, 0.137), V(0.03, 1.176, 0.14)].map(e => ({ p: e, r: 0.003, w: 0.007, c: dark(pk), b: 'chest' })), 5, BACK);
    for (const [, k] of SIDES) { const sp: THREE.Vector3[] = [V(k * 0.062, 1.15, 0.12)]; topAt(k * 0.72, 1.176, 0.007, p); sp.push(V(k * 0.074, 1.196, 0.06), V(k * 0.082, 1.196, 0.0)); for (const [a, y] of [[2.35, 1.15], [2.36, 1.08], [2.3, 1.0], [2.05, 0.94], [1.6, 0.915]]) { topAt(k * a, y, 0.008, p); sp.push(p.clone()); } sp.push(V(k * 0.12, 0.9, 0.12)); r.on(SURF.cotton, 0.03).tube(curve(sp, 22).map((e, i) => ({ p: e, r: 0.0042, w: i < 13 ? 0.0165 : 0.0085, c: i < 13 ? dark(pk, 0.18) : dark(pk, 0.55), b: 'chest' })), 6, V(0, 0.3, 1)); }
  } else r.on(SURF.knit, 0.035).tube(circle(0, 1.203, 0.004, 0.0535, 0.0535, n(24, 14), 'chest', dark(o.top, 0.1), 0.0075, 0.013), 7, UP, { cap: false });

  // ---- arms and hands
  for (const [s, k] of SIDES) {
    const x = k * 0.15, A = 'ar' + s, B = 'fo' + s, end = 0.728, sl = outline([[1.188, 0.012, 0.018, 0], [1.18, 0.025, 0.034, 0], [1.16, 0.036, 0.045, 0], [1.125, 0.044, 0.0515, 0], [1.05, 0.046, 0.051, 0], [0.96, 0.044, 0.048, 0], [0.92, 0.043, 0.047, 0], [0.85, 0.041, 0.045, 0], [0.76, 0.04, 0.043, 0], [end, 0.034, 0.038, 0]]), N = n(24, 14), rows: Ring[] = [];
    for (let i = 0; i <= N; i++) { const y = mix(1.188, end, (i / N) ** 1.06); rows.push({ x: x - k * 0.03 * smooth(1.12, 1.188, y), y, rx: sl(y, 1) + bulk * 0.6, rz: sl(y, 2) + bulk * 0.6, b: y > 1.176 ? ['chest', A, 0.55] : y > 0.98 ? A : y > 0.86 ? [A, B, smooth(0.98, 0.86, y)] : B }); }
    r.on(cloth, 0.05).loft(rows, n(18, 10), { cap: 'top', paint: (_x, y, _z, a) => o.stripe && y < 1.09 && ((y - 0.75) / 0.051) % 1 < 0.42 && y > 0.75 ? o.stripe : mixHex(o.top, dark(o.top, 0.6), 0.4 * noise3(a * 3, y * 9, 6 + k) + 0.3 * Math.exp(-(((y - 0.915) / 0.03) ** 2))), disp: (a, y) => 0.0048 * Math.sin(y * 190 + 2.4 * Math.sin(a + 0.4)) * (Math.exp(-(((y - 0.915) / 0.05) ** 2)) + smooth(0.84, 0.76, y)) + (noise3(a * 2, y * 15, 2 + k) - 0.5) * 0.006 });
    r.on(SURF.knit, 0.035).loft([{ x, y: 0.742, rx: 0.037, rz: 0.041, c: o.stripe ? o.top : dark(o.top, 0.12), b: B }, { x, y: 0.728, rx: 0.0345, rz: 0.0385 }, { x, y: 0.7, rx: 0.031, rz: 0.0355 }, { x, y: 0.694, rx: 0.0285, rz: 0.033 }, { x, y: 0.7, rx: 0.024, rz: 0.029, c: 0x14101a }], n(16, 10), { cap: 'none' });
    r.on(SURF.skin, 0.05).loft([{ x, y: 0.75, rx: 0.02, rz: 0.026, c: o.skin, b: B }, { x, y: 0.71, rx: 0.0175, rz: 0.0235, b: [B, 'ha' + s, 0.6] }, { x, y: 0.69, rx: 0.0165, rz: 0.0225, b: 'ha' + s }], n(12, 8), { cap: 'none' });
    handMesh(r, { x, y: 0.705, z: 0, k, s: 0.88, skin: o.skin, q: q * 0.72, bones: (_f, j) => (j ? 'fj' : 'fi') + s, palm: 'ha' + s, wrist: 'ha' + s, thumb: 'tb' + s });
  }

  // ---- neck, head, face
  r.on(SURF.skin, 0.05).loft([[1.3, 0.044, 0.046, 0.018], [1.28, 0.043, 0.0455, 0.013], [1.255, 0.0415, 0.044, 0.009], [1.23, 0.0415, 0.043, 0.007], [1.2, 0.049, 0.046, 0.004], [1.17, 0.06, 0.05, 0.002]].map(([y, rx, rz, z], i) => ({ y, rx, rz, z, c: mixHex(o.skin, 0x3a1410, i < 2 ? 0.22 : 0.1), b: (i < 1 ? 'head' : i < 3 ? ['neck', 'head', 0.7 - i * 0.25] : i < 4 ? 'neck' : 'chest') as BoneRef })), n(18, 10), { cap: 'none', disp: a => 0.0022 * Math.exp(-(((Math.abs(a - Math.PI) - 0.9) / 0.25) ** 2)) });
  head(r, F, HC, { bone: 'head', jaw: 'jaw', seg: n(44, 26), rows: n(32, 20) }); eyes(r, F, HC, n(12, 9), { brow: o.style === 'puffs' ? 0.85 : 1.05, lash: o.style === 'mess' ? 0.7 : 1.15 }); ears(r, F, HC, o.skin, 'head', 0.95);
  hair(r, o, F, n, q);
  if (o.glasses) {
    r.on(SURF.metal); const g = 0xb58a3c; for (const [, k] of SIDES) { const cx = k * (F.eyeX + 0.001), cy = HC.y + F.eyeY - 0.002; r.tube(Array.from({ length: n(22, 14) + 1 }, (_, i) => { const a = i / n(22, 14) * TAU; return { p: V(cx + Math.cos(a) * 0.0235, cy + Math.sin(a) * 0.0215, HC.z - 0.1015 + (Math.abs(cx + Math.cos(a) * 0.0235) ** 2) * 4.2), r: 0.0013, c: g, b: 'head' }; }), 5, BACK, { cap: false }); r.tube([V(k * 0.0545, cy + 0.004, HC.z - 0.089), V(k * 0.0705, cy + 0.006, HC.z - 0.07), V(k * 0.0735, cy + 0.004, HC.z - 0.02), V(k * 0.073, cy - 0.002, HC.z + 0.012)].map(e => ({ p: e, r: 0.0012, w: 0.0018, c: g, b: 'head' })), 5, UP); }
    r.tube([-1, -0.4, 0.4, 1].map(t => ({ p: V(t * 0.0085, HC.y + F.eyeY + 0.003 + (1 - t * t) * 0.0025, HC.z - 0.1015 - (1 - t * t) * 0.001), r: 0.0013, c: g, b: 'head' })), 5, UP);
  }
  return { r, body: r.take() };
}
function circle(x: number, y: number, z: number, rx: number, rz: number, n: number, b: BoneRef, c: number, r: number, w: number): Knot[] { return Array.from({ length: n + 1 }, (_, i) => { const a = (i % n) / n * TAU; return { p: V(x + Math.sin(a) * rx, y, z + Math.cos(a) * rz), r: w, w: r, c, b }; }); }

function hair(r: RigBuilder, o: KidLook, F: Face, n: (k: number, min?: number) => number, q: number) {
  const C = (h: number) => mixHex(mixHex(o.hair, 0x000000, 0.28), mixHex(o.hair, 0xffc48a, o.style === 'mess' ? 0.2 : 0.1), h), p = V(), on = (d: THREE.Vector3, k: number, out: THREE.Vector3) => headAt(F, Math.acos(THREE.MathUtils.clamp(-d.z, -1, 1)), Math.atan2(d.y, d.x), out, 0).multiplyScalar(k).add(HC), seg = q > 0.6 ? 6 : 5;
  const line = (ph: number) => { const s = Math.sin(ph); return s > 0 ? mix(1.5, o.style === 'mess' ? 0.86 : 0.8, smooth(0, 0.85, s)) : mix(1.5, 2.25, smooth(0, 0.85, -s)); };
  const crown = o.style === 'puffs' ? V(0, 1, 0.1).normalize() : V(o.style === 'bob' ? 0.22 : -0.1, 0.92, 0.35).normalize();
  r.on(SURF.hair, 0.04).grid(n(40, 24), n(12, 8), (u, v) => { const ph = u * TAU, th = mix(line(ph), Math.PI, v); headAt(F, th, ph, p, 0).multiplyScalar(1.012 + 0.035 * smooth(0, 0.22, v)); const d = p.clone().normalize(); p.add(HC); const part = o.style === 'puffs' && Math.abs(p.x) < 0.0035 && p.y > HC.y + 0.03; return r.vert(p.x, p.y, p.z, part ? o.skin : C(0.05), 'head', Math.atan2(d.x, d.z) * 1.8, d.angleTo(crown) * 1.8); }, true);
  if (o.style === 'mess') {
    const N = n(74, 36); for (let i = 0; i < N; i++) { // sunflower spread over the scalp, each tuft leaving the crown with its own idea
      const t = (i + 0.5) / N, an = i * 2.39996, al = 0.12 + 1.75 * Math.sqrt(t), e1 = V(1, 0, 0).addScaledVector(crown, -crown.x).normalize(), e2 = V().crossVectors(crown, e1), d = crown.clone().multiplyScalar(Math.cos(al)).addScaledVector(e1, Math.sin(al) * Math.cos(an)).addScaledVector(e2, Math.sin(al) * Math.sin(an)); const ph = Math.atan2(d.y, d.x), th = Math.acos(-d.z); if (th < line(ph) + 0.02) continue;
      const w = noise3(i * 1.31, 4, 2), w2 = noise3(i * 2.7, 1, 6), ax = V().crossVectors(crown, d).normalize(), out = on(d, 1, V()).sub(HC).normalize(), side = V().crossVectors(ax, out), front = d.z < -0.45, L = front ? 0.5 : 0.42 + 0.25 * w, pts: THREE.Vector3[] = [];
      for (let j = 0; j <= 5; j++) { const s = j / 5, dd = d.clone().applyAxisAngle(ax, L * s * (front ? 1.15 : 1) - 0.12).applyAxisAngle(out, (w2 - 0.5) * 1.3 * s); pts.push(on(dd, 1.035 + 0.1 * Math.sin(s * 2.1) * (0.6 + w * 0.8) + (w > 0.62 ? 0.16 * s * s : 0), V())); } void side;
      lock(r, pts, 0.0165 + 0.005 * w2, 0.0075, C(0.2 + w * 0.8), j => (j > 2 ? ['head', 'hair', (j - 2) * 0.25] : 'head'), out, { seg, tip: 0.04, root: 0.55, tile: 0.03 });
    }
  } else if (o.style === 'bob') {
    const N = n(44, 24); for (let i = 0; i < N; i++) { // falls from a side part to the jaw, turning in at the ends
      const f = (i + 0.5) / N, az = mix(-2.25, 2.25, f), w = noise3(i * 1.7, 8, 1), w2 = noise3(i * 3.1, 2, 5), pts: THREE.Vector3[] = [], sx = Math.sin(az), cz = Math.cos(az), low = -0.083 - 0.014 * w - 0.012 * cz; // az 0 = back
      for (const e of [1.25, 0.95, 0.62, 0.3]) { const d = V(sx * Math.cos(e), Math.sin(e), cz * Math.cos(e) + 0.06).addScaledVector(V(0.2, 0, 0), Math.sin(e) * (e > 0.9 ? 1 : 0.3)).normalize(); pts.push(on(d, 1.06 + 0.02 * w, V())); }
      const wide = pts[3].clone().sub(HC); for (const [y, g] of [[-0.03, 1.05], [-0.06, 1.05 + 0.03 * w2], [low, 0.93]]) pts.push(V(HC.x + wide.x * g, HC.y + y, HC.z + wide.z * g + 0.004)); const M = curve(pts, 9);
      lock(r, M, 0.0155 + 0.004 * w2, 0.0058, C(0.15 + w * 0.75), j => (j > 4 ? ['head', 'hair', Math.min(0.8, (j - 4) * 0.18)] : 'head'), V(sx, 0.2, cz), { seg, tip: 0.35, root: 0.5, tile: 0.032 });
    }
    for (let i = 0; i < 15; i++) { // the front parts to one side and falls past the temples
      const left = i < 9, f = left ? i / 8 : (i - 9) / 5, w = noise3(i * 2.3, 3, 3), k = left ? -1 : 1, x0 = mix(0.026, left ? 0.006 : 0.036, f), pts: THREE.Vector3[] = [];
      for (let j = 0; j <= 7; j++) { const s = j / 7, x = mix(x0, k * (0.0715 + 0.004 * f), Math.sin(s * 1.5708)), y = mix(0.1 - 0.012 * f * (left ? 1 : 0.4) + 0.006, mix(-0.012, 0.03, f) - 0.012 * w, s ** (left ? 2.1 - f * 0.5 : 1.9)), d = V(x / F.w, y / F.h, 0); d.z = -Math.sqrt(Math.max(0.0, 1 - d.x * d.x - d.y * d.y)); if (d.lengthSq() > 1) d.normalize(); if (s > 0.8) d.z = Math.max(d.z, -0.35); pts.push(on(d.normalize(), 1.05 + 0.045 * Math.sin(s * 2.6) + 0.012 * f, V())); }
      lock(r, curve(pts, 8), 0.0135, 0.0055, C(0.25 + w * 0.7), 'head', V(0, 0.3, -1), { seg, tip: 0.3, root: 0.4, tile: 0.032 });
    }
  } else {
    for (const [, k] of SIDES) { // two puffs of tight curls and the bands that hold them
      const P = V(k * 0.082, HC.y + 0.1, HC.z + 0.036), out = V(k * 0.72, 0.62, 0.22).normalize();
      for (let i = 0; i < n(13, 8); i++) { const a = i / n(13, 8) * TAU, e1 = V(0, 0, 1).addScaledVector(out, -out.z).normalize(), e2 = V().crossVectors(out, e1), d0 = V(k * 0.68, 0.62, 0.24).normalize(), rim = d0.clone().multiplyScalar(0.62).addScaledVector(e1, Math.cos(a) * 0.95).addScaledVector(e2, Math.sin(a) * 0.95).normalize(), th = Math.acos(-rim.z), ph = Math.atan2(rim.y, rim.x); if (rim.x * k < -0.02 || th < line(ph) - 0.05) continue; const pts = [0, 0.35, 0.7, 1].map(s => on(rim.clone().lerp(d0, s).normalize(), 1.04 + 0.05 * s, V())); lock(r, pts, 0.017, 0.0045, C(0.2 + 0.5 * noise3(i, k, 1)), 'head', rim, { seg, tip: 0.6, root: 0.5, tile: 0.025 }); }
      r.on(SURF.cotton, 0.02).tube(Array.from({ length: 13 }, (_, i) => { const a = i / 12 * TAU, e1 = V(0, 0, 1).addScaledVector(out, -out.z).normalize(), e2 = V().crossVectors(out, e1); return { p: P.clone().addScaledVector(out, -0.014).addScaledVector(e1, Math.cos(a) * 0.026).addScaledVector(e2, Math.sin(a) * 0.026), r: 0.0075, c: 0xb8862e, b: 'head' as BoneRef }; }), 6, out, { cap: false });
      const ct = P.clone().addScaledVector(out, 0.034), R = 0.052; r.on(SURF.hair, 0.03).ball(ct.x, ct.y, ct.z, R * 0.94, R * 0.94, R * 0.94, C(0.05), ['head', 'hair', 0.35], n(16, 10), n(10, 7), undefined, { disp: (a, y) => 0.004 * Math.sin(a * 7 + y * 160) });
      const N = n(64, 30); for (let i = 0; i < N; i++) { const y = 1 - 2 * (i + 0.5) / N, a = i * 2.39996, h = Math.sqrt(1 - y * y), d = V(Math.cos(a) * h, y, Math.sin(a) * h); if (d.dot(out) < -0.62) continue; const e1 = V(d.y, -d.x, 0.2).normalize(), e2 = V().crossVectors(d, e1), w = noise3(i * 1.9, k * 2, 3), c = ct.clone().addScaledVector(d, R * (0.93 + 0.08 * w)), S = 0.0105 + 0.003 * w; r.on(SURF.hair, 0.014).tube(Array.from({ length: 6 }, (_, j) => { const g = j / 5 * 4.6 + i; return { p: c.clone().addScaledVector(e1, Math.cos(g) * S).addScaledVector(e2, Math.sin(g) * S).addScaledVector(d, 0.004 * Math.sin(j / 5 * Math.PI)), r: 0.0052 * (0.55 + 0.45 * Math.sin(j / 5 * Math.PI)), c: C(0.1 + w * 0.9), b: ['head', 'hair', 0.6] as BoneRef }; }), 4, d, { cap: false }); }
    }
    for (let i = 0; i < 12; i++) { const ph = 0.35 + i / 11 * 2.44, h = line(ph) + 0.01, root = headAt(F, h, ph, V(), 0).multiplyScalar(1.02).add(HC), d = root.clone().sub(HC).normalize(), w = noise3(i, 5, 5); r.on(SURF.hair, 0.012).tube(curve([root, root.clone().addScaledVector(d, 0.004).add(V(0.004 * (w - 0.5), -0.006, -0.002)), root.clone().addScaledVector(d, 0.003).add(V(0.012 * (w - 0.5), -0.0125, 0.001))], 4).map((e, j) => ({ p: e, r: 0.0011 * (1.2 - j / 5), c: C(0.4), b: 'head' })), 3, d, { cap: false }); }
  }
}

export interface KidPose { sit: number; phase: number; walk: number; run: number; step: number; wave: number; tap: number; startle: number; lookYaw: number; lookPitch: number; push: number; t: number; seed: number;
  /** faces: 0..1 each, calm when all are 0 */ fear?: number; joy?: number; talk?: number }
export const kidPose = (seed = 0): KidPose => ({ sit: 0, phase: 0, walk: 0, run: 0, step: 0.5, wave: 0, tap: 0, startle: 0, lookYaw: 0, lookPitch: 0, push: 0, t: 0, seed });
const a = V(), b = V(), c = V(), pole = V(), palm = V(), foot = [V(), V()], hand = [V(), V()];
const hash = (n: number) => { const s = Math.sin(n * 91.7) * 43758.5453; return s - Math.floor(s); };

export class Kid {
  readonly rig: Rig; readonly group: THREE.Group; private sway = 0;
  constructor(look: KidLook, readonly mat: THREE.Material, quality: Quality = 'high') { const k = kidMesh(look, quality); this.rig = new Rig(k.r.bonesOnly(), [[k.body, mat]], 1.4); this.group = this.rig.group; this.group.scale.setScalar(look.height); this.rig.meshes[0].castShadow = true; this.pose(kidPose()); }
  pose(p: KidPose) {
    const g = this.rig, t = p.t + p.seed * 3, br = Math.sin(t * (1.8 + p.run * 6)) * (0.012 + 0.012 * p.run), duty = mix(0.6, 0.36, p.run), sw = Math.sin(p.phase * TAU), st = 1 - p.sit, idle = (1 - p.walk) * st, shift = Math.sin(t * 0.45 + p.seed), fear = clamp01(Math.max(p.fear ?? 0, p.startle, p.run * 0.8)), pitch = [0, 0];
        SIDES.forEach(([, k], i) => {
      const f = foot[i]; pitch[i] = footAt(f, p.phase + i * 0.5, p.step, duty, mix(0.05, 0.24, p.run)) * p.walk * st; f.x = k * (0.08 - 0.02 * p.walk); f.z = f.z * p.walk + p.run * 0.08 + (1 - p.walk) * (i ? 0.02 : -0.03); f.y = f.y * p.walk + 0.075;
    });
    const hip = mix(mix(reachHip(0.777 - p.startle * 0.05, foot, 0.685, 0, 0.08), 0.715 + Math.abs(Math.cos(p.phase * TAU)) * 0.05, p.run), 0.5, p.sit);
    g.rot('root'); g.j('pelvis').off.set((sw * 0.022 * p.walk + shift * 0.02 * idle) * st, hip, 0); g.rot('pelvis', -0.1 * p.run - 0.03 * p.sit, sw * 0.16 * p.walk, sw * 0.03 * p.walk + shift * 0.04 * idle);
    g.rot('chest', -0.04 - 0.2 * p.run - p.sit * 0.1 + br + p.startle * 0.2, -sw * 0.28 * p.walk + p.lookYaw * 0.25, p.wave * -0.06 - shift * 0.05 * idle);
    const raise = 0.035 * Math.max(0, wob(t * 0.31, p.seed)); g.rot('neck', 0.02 - 0.1 * p.startle, p.lookYaw * 0.25, 0); g.rot('head', 0.03 + 0.18 * p.run + p.sit * 0.06 + p.lookPitch + raise - 0.05 * fear, p.lookYaw * 0.5 + 0.05 * wob(t * 0.5, 1), 0.04 * wob(t * 0.6, 2) + p.wave * 0.1 + 0.03 * shift * idle);
    this.sway += (sw * p.walk * 0.1 * (1 + p.run * 2) - this.sway) * 0.2; g.rot('hair', 0.05 * p.run * Math.cos(p.phase * TAU * 2), -this.sway * 0.6, this.sway * 0.6 + 0.01 * wob(t, 6));
    this.face(p, t, fear);
    SIDES.forEach(([s, k], i) => {
      const f = foot[i]; f.lerp(a.set(k * 0.1, 0.078, -0.36 - (i ? 0.05 : 0)), p.sit); pole.set(k * 0.1, p.sit, -1); g.ik('th' + s, 'sh' + s, 'an' + s, f, pole, true); g.rot('an' + s);
      a.set(1, 0, 0); b.copy(DOWN).applyAxisAngle(a, pitch[i] - p.run * 0.5 * clamp01((f.y - 0.12) * 6)); c.copy(BACK).applyAxisAngle(a, pitch[i]).applyAxisAngle(UP, k * -0.14); g.aim('ft' + s, b, c);
      const h = hand[i], qk = sw * k; h.set(k * 0.205, 0.585 + 0.008 * wob(t, i), -0.045 - qk * 0.17 * p.walk); b.set(0, -1, -0.12 - qk * 0.3 * p.walk); palm.set(-k, 0, 0.12);
      if (p.run > 0) { h.lerp(a.set(k * (0.165 - 0.03 * qk), 0.88 + 0.13 * qk, -0.13 - qk * 0.24), p.run); b.lerp(a.set(k * -0.25, 0.35 * qk, -1), p.run); }
      if (p.sit > 0) { h.lerp(a.set(k * 0.125, 0.79, -0.35), p.sit); b.lerp(a.set(k * -0.5, -0.03, -1), p.sit); palm.lerp(a.set(-k * 0.15, -1, 0), p.sit); } // hands on the desk
      if (p.tap > 0 && i) { h.y += 0.03 * p.tap * p.sit; b.lerp(a.set(-0.4, 0.5, -1), p.tap * 0.8); }
      if (p.push > 0) { h.lerp(a.set(k * 0.12, 0.97, -0.4), p.push); b.lerp(a.set(0, 1, -0.15), p.push); palm.lerp(FWD, p.push); }
      if (p.startle > 0) { h.lerp(a.set(k * 0.14, hip + 0.4, -0.2), p.startle * 0.85); b.lerp(a.set(-k * 0.25, 1, -0.2), p.startle * 0.8); palm.lerp(a.set(-k * 0.4, 0, -1), p.startle * 0.6); }
      if (p.wave > 0 && i) { const w = Math.sin(t * 8.5); h.lerp(a.set(0.27 + 0.05 * w, 1.33, -0.13), p.wave); b.lerp(a.set(0.38 * w, 1, -0.08), p.wave); palm.lerp(FWD, p.wave); }
      pole.set(k * 0.6, -0.7, 0.9); if (p.sit > 0) pole.lerp(a.set(k * 0.55, -1, 0.35), p.sit); if (p.wave > 0 && i) pole.lerp(a.set(0.8, -1, 0.1), p.wave); g.ik('ar' + s, 'fo' + s, 'wr' + s, h, pole); g.rot('wr' + s);
      if (b.lengthSq() < 0.02) b.set(0, 0.1, -1); if (palm.lengthSq() < 0.02) palm.set(-k, 0, 0); g.aim('ha' + s, b, c.crossVectors(palm, b).multiplyScalar(k));
      const flat = Math.max(p.push, p.wave * i, p.startle * 0.6), curl = mix(0.28 + 0.75 * p.run + 0.04 * wob(t * 0.8, i + 3), 0.04, flat) - 0.12 * p.sit * (1 - p.run); g.rot('fi' + s, 0, 0, -k * curl); g.rot('fj' + s, 0, 0, -k * (curl * 1.3 + 0.05)); g.rot('tb' + s, 0.15 * flat, 0, -k * (0.15 + 0.3 * p.run));
    });
  }
  private face(p: KidPose, t: number, fear: number) {
    const g = this.rig, joy = p.joy ?? 0, bt = t / 3.7, bi = Math.floor(bt), bf = (bt - bi) * 3.7 - 0.6 - 2.2 * hash(bi + p.seed), twice = hash(bi + 7) > 0.8 ? 0.28 : 0, blink = Math.max(0, 1 - Math.abs(bf) / 0.09, twice ? 1 - Math.abs(bf - twice) / 0.09 : 0);
    const dart = Math.floor(t * (0.7 + fear * 1.6)), gx = (hash(dart + p.seed * 5) - 0.5) * (0.16 + 0.35 * fear) + p.lookYaw * 0.12, gy = (hash(dart + 40) - 0.5) * 0.1 + p.lookPitch * 0.15, open = 0.45 + 0.17 * fear - 0.13 * joy, up = open * (1 - blink), low = (-0.2 - 0.06 * fear + 0.13 * joy) * (1 - blink * 0.4);
    const talk = (p.talk ?? 0) * Math.max(0, Math.sin(t * 17) * 0.6 + Math.sin(t * 11.3) * 0.5), jaw = 0.02 + 0.16 * fear * (0.8 + 0.2 * wob(t * 3, 2)) + 0.045 * joy + 0.13 * talk; g.rot('jaw', -jaw);
    SIDES.forEach(([s, k]) => {
      g.rot('ey' + s, gy, gx); g.rot('lu' + s, up + gy * 0.7); g.rot('ll' + s, low); const B = g.j('br' + s), M = g.j('mo' + s); B.off.copy(B.bind).sub(B.parent!.bind); M.off.copy(M.bind).sub(M.parent!.bind);
      B.off.y += 0.005 * fear + 0.0028 * joy; g.rot('br' + s, 0, 0, -k * (0.02 + 0.3 * fear + 0.1 * joy)); M.off.y += 0.0014 + 0.0092 * joy - 0.0045 * fear - jaw * 0.02; M.off.x += k * (0.0062 * joy - 0.0015 * fear); M.off.z += 0.0055 * joy; g.rot('mo' + s);
    });
  }
  dispose() { this.rig.dispose(); }
}
