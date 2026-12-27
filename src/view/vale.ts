/** Ms. Vale and what wears her: mesh, skeleton and pose. Purely a figure; characters.ts decides what she is doing. */
import * as THREE from 'three';
import { SURF, type Quality } from './detail.ts';
import { curve, ears, endRound, eyeAt, eyes, FacePainter, FACES, handMesh, headAt, lock, shoe, V } from './people.ts';
import { clamp01, damp, mix, mixHex, noise3, Rig, RigBuilder, smooth, wob, type BoneRef, type Knot, type Ring } from './rig.ts';

export const SIDES = [['L', -1], ['R', 1]] as const;
export const DOWN = V(0, -1, 0), BACK = V(0, 0, 1), FWD = V(0, 0, -1), UP = V(0, 1, 0);
const TAU = Math.PI * 2, F = FACES.vale, HC = V(0, 1.605, 0);
const COAT = 0x80704f, COAT_D = 0x574832, LINING = 0x33262b, SKIRT = 0x453a4c, BLOUSE = 0xd9d0c0, TIGHT = 0x3d3640, LEATHER = 0x3a1d1c, HAIR = 0x3e2a22, HAIR_L = 0x6e4e3a;
const PALE = 0x776e80, PALE_D = 0x3c3448, INK = 0x1c1824;
/** Glow colours are linear and above one so bloom finds them; the materials carry the overall strength. */
export const GLOW = new THREE.Color(0.35, 1.15, 2.6);

/** Where the face lets go of the skull: high at the hairline, wide at the cheeks, under the chin. */
const rim = (ph: number) => 1.2 - 0.42 * smooth(0.15, 1, Math.sin(ph));
/** The six seams of her face. One runs down through nose and lips. */
const SEAM = [-0.66, 0.56, 1.42, 2.6, 3.82, 4.66, 5.623185];
const seam = (i: number, v: number) => SEAM[i] + 0.1 * Math.sin(v * 8.5 + (i % 6) * 2.4) * v * (1 - v) * 3 * (i % 6 === 5 ? 0.35 : 1);
const petalAt = (i: number, u: number, v: number, out: THREE.Vector3, k = 1) => { const ph = mix(seam(i, v), i === 5 ? seam(0, v) + TAU : seam(i + 1, v), u); headAt(F, Math.max(0.004, v * rim(ph)), ph, out).multiplyScalar(k); return ph; };

/** Smooth body outline: rows of [y, rx, rz, z] listed top to bottom. */
export function outline(rows: number[][]) {
  return (y: number, i: number) => {
    let j = 0; while (j < rows.length - 2 && y < rows[j + 1][0]) j++; const a = rows[Math.max(0, j - 1)], b = rows[j], c = rows[j + 1], d = rows[Math.min(rows.length - 1, j + 2)], t = clamp01((y - b[0]) / (c[0] - b[0]));
    return 0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t * t * t);
  };
}
const coatRows = outline([[1.447, 0.058, 0.055, 0.014], [1.425, 0.096, 0.068, 0.012], [1.4, 0.138, 0.08, 0.008], [1.37, 0.16, 0.09, 0.005], [1.31, 0.167, 0.104, 0.0], [1.2, 0.158, 0.113, 0], [1.09, 0.143, 0.107, 0], [0.99, 0.147, 0.112, 0], [0.88, 0.171, 0.14, 0], [0.76, 0.184, 0.156, 0], [0.64, 0.195, 0.17, 0], [0.52, 0.206, 0.183, 0], [0.41, 0.215, 0.194, 0], [0.345, 0.219, 0.199, 0]]);
const gap = (y: number) => mix(0.5, 0.36, smooth(1.3, 0.5, y)) + 0.05 * smooth(0.7, 0.35, y);
/** Coat surface at angle a (0 = back), height y, pushed out by `off`. */
function coatAt(a: number, y: number, off: number, out: THREE.Vector3) {
  const f = smooth(1.0, 0.36, y), s = Math.sin(a), c = Math.cos(a), waist = Math.exp(-(((y - 1.06) / 0.09) ** 2));
  const d = off + f * (0.0125 * Math.sin(a * 7 + 1.5 * Math.sin(a * 2 + 1)) + 0.006 * Math.sin(a * 15 + 2)) + (noise3(a * 2.6 + 9, y * 7, 2) - 0.5) * 0.01 + waist * 0.004 * Math.sin(a * 11 + y * 60);
  return out.set(Math.sign(s) * Math.abs(s) ** 0.9 * (coatRows(y, 1) + d), y, coatRows(y, 3) + Math.sign(c) * Math.abs(c) ** 0.9 * (coatRows(y, 2) + d));
}
const HEM = 8, hemDir = Array.from({ length: HEM }, (_, i) => V(Math.sin(i / HEM * TAU), 0, Math.cos(i / HEM * TAU)));
/** Skirts hang from eight chains of two bones around the hips. */
function hemWeight(x: number, y: number, z: number): BoneRef {
  if (y > 0.97) return 'pelvis'; const t = ((Math.atan2(x, z) / TAU + 1) % 1) * HEM, i = Math.floor(t) % HEM, f = t - Math.floor(t), j = (i + 1) % HEM, k = smooth(0.97, 0.86, y), low = smooth(0.74, 0.56, y);
  if (k < 1) return [['pelvis', 1 - k], ['ha' + i, k * (1 - f)], ['ha' + j, k * f]]; return [['ha' + i, (1 - f) * (1 - low)], ['ha' + j, f * (1 - low)], ['hb' + i, (1 - f) * low], ['hb' + j, f * low]];
}

function paper(g: CanvasRenderingContext2D) { // staff card and register share the spare half of her paint map
  g.fillStyle = '#e8e4d8'; g.fillRect(516, 260, 160, 232); g.fillStyle = '#27507e'; g.fillRect(516, 260, 160, 44); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '700 24px Verdana'; g.fillText('STAFF', 596, 290);
  g.fillStyle = '#8a9aa6'; g.fillRect(546, 316, 100, 108); g.fillStyle = '#4a2c20'; g.beginPath(); g.arc(596, 356, 31, 0, 7); g.arc(596, 326, 14, 0, 7); g.fill(); g.fillStyle = '#c9ac98'; g.beginPath(); g.ellipse(596, 364, 21, 27, 0, 0, 7); g.fill(); g.fillStyle = '#86704a'; g.fillRect(560, 398, 72, 26); g.fillStyle = '#2a1a1a'; g.fillRect(585, 358, 6, 3); g.fillRect(601, 358, 6, 3); g.fillRect(589, 377, 14, 2);
  g.fillStyle = '#2c2c34'; g.font = '700 19px Verdana'; g.fillText('Ms. VALE', 596, 450); g.fillStyle = '#667'; g.fillRect(540, 462, 112, 5); g.fillRect(552, 474, 88, 5);
  g.fillStyle = '#efeadb'; g.fillRect(700, 260, 176, 236); g.fillStyle = '#23232b'; g.font = '700 17px Georgia'; g.fillText('ROOM 104', 788, 284); g.strokeStyle = '#8fa3bd'; g.lineWidth = 1.5; for (let i = 0; i < 10; i++) { g.beginPath(); g.moveTo(712, 306 + i * 19); g.lineTo(864, 306 + i * 19); g.stroke(); }
  g.strokeStyle = '#30344a'; g.lineWidth = 2.2; for (let i = 0; i < 9; i++) { g.beginPath(); for (let k = 0; k < 24; k++) { const x = 730 + k * 3.6 * (0.7 + (i * 7 % 5) * 0.09), y = 300 + i * 19 + Math.sin(k * 1.9 + i * 3) * 4; k ? g.lineTo(x, y) : g.moveTo(x, y); } if (i !== 6) g.stroke(); g.beginPath(); g.moveTo(714, 298 + i * 19); g.lineTo(718, 303 + i * 19); g.lineTo(725, 291 + i * 19); if (i < 3) g.stroke(); }
}
const tileUv = (x: number, y: number, w: number, h: number) => (u: number, v: number): [number, number] => [(x + clamp01(u) * w) / 1024, 1 - (y + (1 - clamp01(v)) * h) / 512];

export interface ValeMesh { r: RigBuilder; body: THREE.BufferGeometry; glow: THREE.BufferGeometry }
const built = new Map<Quality, ValeMesh>();
let faceMap: THREE.Texture | null = null;
export const valeMap = () => faceMap ??= (() => { const f = new FacePainter(F).face(); paper(f.g); return f.texture(); })();
/** Built once per quality and shared by every figure that needs her shape. */
export function valeMesh(quality: Quality = 'high'): ValeMesh { let m = built.get(quality); if (!m) built.set(quality, m = buildVale(quality === 'high' ? 0.55 : quality === 'standard' ? 0.47 : 0.34)); return m; }

function buildVale(q: number): ValeMesh {
  const r = new RigBuilder(), p = V(), p2 = V(), n = (k: number, min = 4) => Math.max(min, Math.round(k * q)), nf = (k: number, min = 4) => Math.max(min, Math.round(k * Math.min(0.73, q * 1.33))); // the face opens along these lines, so it keeps more
  r.bone('root', null, 0, 0, 0).bone('pelvis', 'root', 0, 0.92, 0).bone('chest', 'pelvis', 0, 1.12, 0).bone('neck', 'chest', 0, 1.4, 0.01).bone('head', 'neck', 0, 1.51, 0).bone('board', 'chest', 0, 1.1, -0.3).bone('hair', 'head', 0, 1.66, 0.03)
    .bone('ring', 'head', 0, 1.594, -0.045).bone('ringB', 'head', 0, 1.594, -0.02).bone('ringC', 'head', 0, 1.594, 0.01);
  for (let i = 0; i < HEM; i++) { const d = hemDir[i]; r.bone('ha' + i, 'pelvis', d.x * 0.13, 0.94, d.z * 0.1).bone('hb' + i, 'ha' + i, d.x * 0.17, 0.66, d.z * 0.14); }
  for (let i = 0; i < 6; i++) {
    const ph = petalAt(i, 0.5, 1, p); void ph; r.bone('p' + i, 'head', HC.x + p.x, HC.y + p.y, HC.z + p.z); petalAt(i, 0.5, 0.45, p); r.bone('q' + i, 'p' + i, HC.x + p.x, HC.y + p.y, HC.z + p.z);
    const a = i / 6 * TAU + 0.3; r.bone('i' + i, 'head', Math.cos(a) * 0.05, 1.594 + Math.sin(a) * 0.066, -0.03);
  }
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4; r.bone('c' + i, 'head', Math.cos(a) * 0.045, 1.594 + Math.sin(a) * 0.055, -0.02); }
  for (const [s, k] of SIDES) { const e = eyeAt(F, HC, k), par = k < 0 ? 'p3' : 'p0'; for (const m of ['ey', 'lu', 'll']) r.bone(m + s, par, e.x, e.y, e.z); r.bone('br' + s, par, e.x, e.y + 0.02, e.z); }
  for (const [s, k] of SIDES) {
    r.bone('th' + s, 'pelvis', k * 0.085, 0.9, 0).bone('sh' + s, 'th' + s, k * 0.085, 0.5, 0).bone('an' + s, 'sh' + s, k * 0.085, 0.08, 0).bone('ft' + s, 'an' + s, k * 0.085, 0.08, 0)
      .bone('ar' + s, 'chest', k * 0.172, 1.35, 0.008).bone('fo' + s, 'ar' + s, k * 0.172, 1.08, 0.008).bone('wr' + s, 'fo' + s, k * 0.172, 0.83, 0.008).bone('ha' + s, 'wr' + s, k * 0.172, 0.83, 0.008).bone('tb' + s, 'ha' + s, k * 0.17, 0.8, -0.03)
      .bone('tear' + s, 'chest', k * 0.075, 1.29, 0.1).bone('xa' + s, 'chest', k * 0.075, 1.3, 0.09).bone('xb' + s, 'xa' + s, k * 0.075, 0.6, 0.09).bone('xh' + s, 'xb' + s, k * 0.075, -0.14, 0.09).bone('band' + s, 'xb' + s, k * 0.075, 0.42, 0.09);
    for (let f = 0; f < 4; f++) {
      const o = f - 1.5; r.bone(`fi${s}${f}`, 'ha' + s, k * 0.172, 0.758, 0.008 + o * 0.0186).bone(`fj${s}${f}`, `fi${s}${f}`, k * 0.172, 0.722, 0.008 + o * 0.0186);
      r.bone(`xf${s}${f}`, 'xh' + s, k * 0.075, -0.37, 0.09 + o * 0.026).bone(`xg${s}${f}`, `xf${s}${f}`, k * 0.075, -0.49, 0.09 + o * 0.031).bone(`xk${s}${f}`, `xg${s}${f}`, k * 0.075, -0.6, 0.09 + o * 0.034);
    }
  }
  r.bone('bandC', 'chest', 0, 1.2, 0);

  // ---- legs, stockings, shoes
  for (const [s, k] of SIDES) {
    const x = k * 0.085, T = 'th' + s, S = 'sh' + s, w = (y: number): BoneRef => y > 0.56 ? T : y > 0.44 ? [T, S, smooth(0.56, 0.44, y)] : [S, 'an' + s, clamp01((0.4 - y) / 0.28)];
    const leg = outline([[0.88, 0.064, 0.072, 0], [0.74, 0.058, 0.064, -0.004], [0.62, 0.05, 0.053, -0.005], [0.55, 0.0455, 0.049, -0.007], [0.5, 0.0445, 0.0495, -0.008], [0.45, 0.0415, 0.044, 0], [0.38, 0.043, 0.0475, 0.012], [0.31, 0.041, 0.045, 0.014], [0.22, 0.032, 0.035, 0.009], [0.14, 0.0255, 0.03, 0.005], [0.08, 0.027, 0.034, 0.003]]), N = n(22, 12), rows: Ring[] = [];
    for (let i = 0; i <= N; i++) { const y = mix(0.88, 0.08, i / N); rows.push({ x: x + k * 0.004 * Math.sin((0.5 - y) * 6), y, z: leg(y, 3), rx: leg(y, 1), rz: leg(y, 2), c: mixHex(TIGHT, 0x6a5a5c, 0.25 * Math.exp(-(((y - 0.5) / 0.05) ** 2))), b: w(y) }); }
    r.on(SURF.knit, 0.035).loft(rows, n(18, 10), { disp: (a, y) => 0.0035 * Math.exp(-(((y - 0.505) / 0.03) ** 2)) * Math.max(0, -Math.cos(a)) + 0.0014 * Math.sin(y * 330 + Math.sin(a) * 2) * smooth(0.17, 0.09, y) });
    // a laced heel, creased across the vamp and scuffed at the toe
    const prof = [[0, 0.021, 0.036, 0.075], [0.1, 0.0285, 0.036, 0.093], [0.24, 0.0285, 0.035, 0.092], [0.4, 0.029, 0.031, 0.086], [0.55, 0.0355, 0.02, 0.068], [0.7, 0.0405, 0.012, 0.052], [0.84, 0.04, 0.0105, 0.042], [0.94, 0.0315, 0.0125, 0.034], [1, 0.012, 0.016, 0.024]];
    shoe(r, x, k, 0.062, 0.225, prof, n(20, 12), n(26, 14), SURF.leather, LEATHER, 'ft' + s, (v, a) => mixHex(mixHex(LEATHER, 0x8a5a48, 0.35 * smooth(0.86, 1, v) + 0.18 * Math.max(0, Math.sin(v * 70)) * smooth(0.55, 0.62, v) * smooth(0.78, 0.7, v)), 0x120a0c, Math.cos(a) < -0.5 ? 0.6 : 0));
    r.on(SURF.matte).grid(n(20, 12), n(16, 8), (u, v) => { const a = u * TAU, e = 0.5 - 0.5 * Math.cos(v * Math.PI); let j = 0; while (j < prof.length - 2 && e > prof[j + 1][0]) j++; const t = (e - prof[j][0]) / (prof[j + 1][0] - prof[j][0]), W = (mix(prof[j][1], prof[j + 1][1], t) + 0.0025) * endRound(e), y = mix(prof[j][2], prof[j + 1][2], t), sn = Math.sin(a), cs = Math.cos(a); return r.vert(x + Math.sign(sn) * Math.abs(sn) ** 0.5 * W - k * 0.012 * smooth(0.4, 1, e), y + (cs > 0 ? 0.003 : -0.004), 0.0635 - e * 0.228, 0x1a1212, 'ft' + s); });
    r.loft([{ x, y: 0.04, z: 0.04, rx: 0.0265, rz: 0.024, c: 0x20140f, b: 'ft' + s, sq: 2.8 }, { x, y: 0.012, z: 0.043, rx: 0.0215, rz: 0.021 }, { x, y: 0.0, z: 0.043, rx: 0.0215, rz: 0.021, c: 0x0e0a0a }], n(14, 8));
    r.on(SURF.leather, 0.05).tube(ringPath(x, 0.0915, 0.026, 0.0285, 0.041, n(16, 8), 0.12), 5, UP); // topline
    for (let i = 0; i < 4; i++) r.on(SURF.matte).tube([-1, -0.3, 0.3, 1].map(t => ({ p: V(x + t * 0.0125, 0.0895 - i * 0.0062 - t * t * 0.0045 + (i === 3 ? 0.0004 : 0), -0.02 - i * 0.0115), r: 0.0016, w: 0.0021, c: 0x1a0e10, b: 'ft' + s })), 5, UP);
  }

  // ---- pleated skirt and blouse
  const sk = outline([[1.012, 0.1225, 0.0985, 0], [0.975, 0.1235, 0.0995, 0], [0.93, 0.132, 0.107, 0], [0.84, 0.146, 0.121, 0], [0.7, 0.158, 0.136, 0], [0.55, 0.17, 0.151, 0], [0.42, 0.18, 0.164, 0]]), PL = 26;
  r.on(SURF.cotton, 0.05).grid(PL * (q > 0.6 ? 4 : 3), n(9, 5), (u, v) => {
    const y = mix(1.012, 0.42, v), t = u * PL, f = t - Math.floor(t + 1e-6), a = u * TAU, open = smooth(0.9, 0.42, y), d = (f < 0.72 ? f / 0.72 : (1 - f) / 0.28) * mix(0.004, 0.0125, open) + (noise3(a * 2, y * 4, 5) - 0.5) * 0.006 * open, x = Math.sin(a) * (sk(y, 1) + d), z = Math.cos(a) * (sk(y, 2) + d), plaid = Math.abs(((y * 14) % 1) - 0.5) > 0.44 || Math.abs(((u * 13) % 1) - 0.5) > 0.45;
    return r.vert(x, y - 0.002 * f, z, mixHex(plaid ? 0x6d5a6c : SKIRT, 0x17121c, f > 0.72 ? 0.65 : 0.12 * v), hemWeight(x, y, z), u * PL * 0.8, y / 0.05);
  });
  r.on(SURF.cotton, 0.05).tube(Array.from({ length: 29 }, (_, i) => { const a = i / 28 * TAU; return { p: V(Math.sin(a) * 0.124, 1.003, Math.cos(a) * 0.1), r: 0.0035, w: 0.013, c: 0x332a38, b: 'pelvis' }; }), 6, BACK, { cap: false });
  const bl = outline([[1.45, 0.05, 0.05, 0.01], [1.428, 0.062, 0.056, 0.008], [1.4, 0.1, 0.066, 0.004], [1.33, 0.136, 0.088, -0.002], [1.24, 0.131, 0.103, -0.006], [1.15, 0.117, 0.093, -0.002], [1.06, 0.109, 0.084, 0], [0.97, 0.116, 0.092, 0]]), blouse: Ring[] = [];
  for (let i = 0; i <= n(18, 9); i++) { const y = mix(1.45, 0.97, i / n(18, 9)); blouse.push({ y, rx: bl(y, 1), rz: bl(y, 2), z: bl(y, 3), c: BLOUSE, b: y > 1.18 ? 'chest' : ['pelvis', 'chest', smooth(0.98, 1.18, y)] }); }
  const front = (y: number) => bl(y, 3) - bl(y, 2);
  r.on(SURF.cotton, 0.045).loft(blouse, n(36, 18), { cap: 'none', disp: (a, y) => 0.0035 * Math.sin(a * 6 + y * 30) * smooth(1.25, 1.0, y) + (noise3(a * 3, y * 12, 3) - 0.5) * 0.006 });
  r.tube(Array.from({ length: 9 }, (_, i) => { const y = mix(1.42, 0.98, i / 8); return { p: V(0, y, front(y) - 0.0025), r: 0.0016, w: 0.012, c: 0xe4dccd, b: y > 1.18 ? 'chest' : ['pelvis', 'chest', smooth(0.98, 1.18, y)] as BoneRef }; }), 6, FWD);
  for (let i = 0; i < 6; i++) { const y = 1.4 - i * 0.072; r.on(SURF.gloss).ball(0, y, front(y) - 0.005, 0.0052, 0.0052, 0.002, 0xc9bda6, y > 1.18 ? 'chest' : ['pelvis', 'chest', smooth(0.98, 1.18, y)], 8, 4); }
  for (const [, k] of SIDES) r.on(SURF.cotton, 0.04).tube([[0, 1.452, 0.056], [0.03, 1.452, 0.045], [0.052, 1.447, 0.008], [0.049, 1.436, -0.034], [0.03, 1.418, -0.063], [0.042, 1.39, -0.083]].map(([x, y, z], i) => ({ p: V(k * x, y, z), r: 0.0042, w: [0.013, 0.013, 0.014, 0.017, 0.019, 0.004][i], c: 0xe6dfd0, b: 'chest' })), 6, V(0, 0.4, 1));

  // ---- the coat: open wool, rolled edges, patch pockets, a half belt
  const NU = n(76, 36), NV = n(44, 22), wool = (a: number, y: number) => mixHex(mixHex(COAT, COAT_D, 0.55 * smooth(0.55, 0.35, y) + 0.5 * noise3(a * 3, y * 6, 7) - 0.1), 0xb09a70, 0.3 * smooth(0.72, 1, noise3(a * 9, y * 16, 1)) + 0.25 * Math.max(0, Math.sin(a * 7 + 1.5 * Math.sin(a * 2 + 1))) * smooth(0.8, 0.4, y));
  const coatBone = (x: number, y: number, z: number): BoneRef => y > 1.2 ? 'chest' : y > 0.97 ? ['pelvis', 'chest', smooth(0.98, 1.2, y)] : hemWeight(x, y, z), edge = (y: number) => Math.PI - gap(y);
  r.on(SURF.wool, 0.055).grid(NU, NV, (u, v) => { const y = mix(1.447, 0.345, v ** 0.94), a = mix(-edge(y), edge(y), u); coatAt(a, y, 0, p); return r.vert(p.x, p.y, p.z, wool(a, y), coatBone(p.x, y, p.z), a * 0.17 / 0.055, y / 0.055); });
  r.on(SURF.cotton, 0.05).grid(n(40, 20), n(14, 8), (u, v) => { const y = mix(1.0, 0.352, v), a = mix(-edge(y), edge(y), u); coatAt(a, y, -0.0065, p); return r.vert(p.x, p.y, p.z, LINING, coatBone(p.x, y, p.z), a * 3, y / 0.05); }, true);
  const HN = n(60, 28); r.on(SURF.wool, 0.055).tube(Array.from({ length: HN + 1 }, (_, i) => { const a = mix(-edge(0.35), edge(0.35), i / HN); coatAt(a, 0.35, -0.002, p); return { p: p.clone(), r: 0.0075, w: 0.0105, c: mixHex(COAT_D, 0x2f2519, 0.35), b: coatBone(p.x, 0.35, p.z) }; }), 6, BACK);
  for (const [, k] of SIDES) {
    // shawl collar rolling into the front edge
    const pts: [THREE.Vector3, number][] = [[V(0, 1.462, 0.068), 0.026], [V(k * 0.036, 1.462, 0.058), 0.026], [V(k * 0.066, 1.454, 0.026), 0.028], [V(k * 0.083, 1.434, -0.016), 0.031]];
    for (const [y, w] of [[1.39, 0.034], [1.34, 0.035], [1.28, 0.031], [1.22, 0.024], [1.16, 0.016]]) { coatAt(k * (edge(y) - 0.1), y, 0.008, p); pts.push([p.clone(), w]); }
    for (let y = 1.1; y > 0.35; y -= 0.075) { coatAt(k * (edge(y) - 0.03), y, 0.004, p); pts.push([p.clone(), 0.011]); }
    const cv = new THREE.CatmullRomCurve3(pts.map(e => e[0]), false, 'centripetal'), M = n(48, 26); r.on(SURF.knit, 0.045).tube(Array.from({ length: M + 1 }, (_, i) => { const t = i / M, f = t * (pts.length - 1), j = Math.min(pts.length - 2, Math.floor(f)); cv.getPoint(t, p); return { p: p.clone(), r: mix(0.009, 0.0065, smooth(0.3, 0.6, t)), w: mix(pts[j][1], pts[j + 1][1], f - j), c: mixHex(COAT_D, 0x9a835a, 0.18), b: coatBone(p.x, p.y, p.z) }; }), 9, V(0, 0.5, 1));
    // pocket: a slightly full patch, stitched down, with a welt
    const pk = (u: number, v: number, off: number, out: THREE.Vector3) => { const e = Math.min(1, Math.min(u, 1 - u, 1 - v) * 9), y = mix(0.885, 0.755, v); return coatAt(k * mix(1.62, 2.24, u), y, off * e + 0.0015 + 0.008 * Math.sin(u * Math.PI) * (1 - v) * e, out); };
    r.on(SURF.wool, 0.055).grid(n(12, 6), n(9, 5), (u, v) => { pk(u, v, 0.007, p); return r.vert(p.x, p.y, p.z, mixHex(wool(u * 2, p.y), COAT_D, 0.3), coatBone(p.x, p.y, p.z), u * 2, p.y / 0.055); });
    r.on(SURF.knit, 0.045).tube(Array.from({ length: 9 }, (_, i) => { pk(i / 8, 0.02, 0.009, p); return { p: p.clone(), r: 0.0045, w: 0.0085, c: COAT_D, b: coatBone(p.x, p.y, p.z) }; }), 6, V(k * 0.6, 0, -0.6));
    // seam down the back panel
    r.on(SURF.wool, 0.055).tube(Array.from({ length: n(16, 8) + 1 }, (_, i) => { const y = mix(1.36, 0.37, i / n(16, 8)); coatAt(k * 0.62, y, 0.0008, p); return { p: p.clone(), r: 0.0018, w: 0.003, c: COAT_D, b: coatBone(p.x, p.y, p.z) }; }), 4, BACK);
  }
  r.on(SURF.wool, 0.055).tube(Array.from({ length: 13 }, (_, i) => { coatAt(mix(-0.85, 0.85, i / 12), 1.035, 0.007, p); return { p: p.clone(), r: 0.004, w: 0.019, c: COAT_D, b: ['pelvis', 'chest', 0.2] as BoneRef }; }), 7, BACK);
  for (const [, k] of SIDES) { coatAt(k * 0.72, 1.035, 0.013, p); r.on(SURF.gloss).ball(p.x, p.y, p.z, 0.0105, 0.0105, 0.004, 0x2a1a12, ['pelvis', 'chest', 0.2], 12, 5); }
  for (let i = 0; i < 4; i++) { const y = 1.09 - i * 0.12; coatAt(edge(y) - 0.09, y, 0.0105, p); r.on(SURF.gloss).ball(p.x, p.y, p.z, 0.0115, 0.0115, 0.004, 0x2a1a12, coatBone(p.x, p.y, p.z), 12, 5).ball(p.x, p.y, p.z - 0.0035, 0.007, 0.007, 0.002, 0x120a08, coatBone(p.x, p.y, p.z), 10, 4); }

  // ---- lanyard and photo card
  for (const [, k] of SIDES) r.on(SURF.cotton, 0.02).tube(curve([V(k * 0.052, 1.462, 0.03), V(k * 0.062, 1.44, -0.03), V(k * 0.056, 1.38, -0.081), V(k * 0.036, 1.29, -0.1125), V(k * 0.012, 1.19, -0.1165), V(0, 1.165, -0.117)], n(18, 10)).map(e => ({ p: e, r: 0.0011, w: 0.0062, c: 0x8c1f2a, b: 'chest' })), 5, V(0, 1, -0.2));
  r.on(SURF.metal).tube([V(0, 1.172, -0.118), V(0, 1.158, -0.1195), V(0, 1.146, -0.119)].map((e, i) => ({ p: e, r: 0.003, w: [0.007, 0.0045, 0.006][i], c: 0xb8bcc4, b: 'chest' })), 6, FWD);
  const card = tileUv(516, 260, 160, 232); r.on(SURF.gloss).box(0, 1.1, -0.1195, 0.058, 0.084, 0.0035, 0xffffff, 'chest', 0.04, 0, 0.05, (x, y, z) => z < 0.5 ? card(1 - (1 - x) * 1.0, y) : [0.998, 0.002]);

  // ---- sleeves: folds bunch at the elbow, cuffs turned back
  for (const [s, k] of SIDES) {
    const x = k * 0.172, z = 0.008, A = 'ar' + s, B = 'fo' + s, sl = outline([[1.412, 0.014, 0.02, 0], [1.402, 0.03, 0.038, 0], [1.38, 0.042, 0.052, 0], [1.35, 0.049, 0.059, 0], [1.3, 0.0525, 0.06, 0], [1.2, 0.05, 0.056, 0], [1.1, 0.046, 0.051, 0], [1.05, 0.046, 0.05, 0], [0.97, 0.042, 0.046, 0], [0.9, 0.041, 0.045, 0], [0.862, 0.043, 0.047, 0]]), N = n(34, 18), rows: Ring[] = [];
    for (let i = 0; i <= N; i++) { const y = mix(1.412, 0.862, (i / N) ** 1.08); rows.push({ x: x - k * 0.034 * smooth(1.34, 1.412, y), y, z, rx: sl(y, 1), rz: sl(y, 2), b: y > 1.395 ? ['chest', A, 0.55] : y > 1.14 ? A : y > 1.0 ? [A, B, smooth(1.14, 1.01, y)] : B }); }
    r.on(SURF.wool, 0.055).loft(rows, n(24, 12), { cap: 'top', paint: (_x, y, _z, a) => mixHex(wool(a + k * 3, y), COAT_D, 0.35 * Math.exp(-(((y - 1.08) / 0.05) ** 2))), disp: (a, y) => { const e = Math.exp(-(((y - 1.08) / 0.06) ** 2)), c = smooth(0.95, 0.87, y); return 0.0055 * e * Math.sin(y * 210 + 2.2 * Math.sin(a + 0.6)) + 0.003 * c * Math.sin(y * 260 + Math.sin(a * 2)) + (noise3(a * 2 + 4, y * 14, 3 + k) - 0.5) * 0.007; } });
    r.on(SURF.knit, 0.045).loft([{ x, y: 0.892, z, rx: 0.0425, rz: 0.0465, c: COAT_D, b: B }, { x, y: 0.89, z, rx: 0.0475, rz: 0.0515 }, { x, y: 0.868, z, rx: 0.049, rz: 0.053 }, { x, y: 0.846, z, rx: 0.0485, rz: 0.0525 }, { x, y: 0.84, z, rx: 0.045, rz: 0.049, c: 0x3a2f20 }, { x, y: 0.846, z, rx: 0.038, rz: 0.042, c: 0x1a1512 }, { x, y: 0.885, z, rx: 0.03, rz: 0.034, c: 0x0c0a0a }], n(24, 12), { cap: 'none' });
    r.on(SURF.wool, 0.055).tube(Array.from({ length: 17 }, (_, i) => { const a = i / 16 * TAU, y = 1.352 + Math.cos(a) * 0.058; return { p: V(k * (0.139 + 0.012 * Math.cos(a) * -1 + 0.012 * Math.abs(Math.sin(a))), y, 0.006 + Math.sin(a) * 0.069), r: 0.0032, c: COAT_D, b: ['chest', A, 0.2 + 0.25 * clamp01(Math.cos(a))] as BoneRef }; }), 5, V(k, 0, 0)); // armhole seam
    // the wrist that slides out of the sleeve is not the colour it should be
    r.on(SURF.alien, 0.09).loft([{ x, y: 1.02, z, rx: 0.026, rz: 0.03, c: PALE_D, b: B }, { x, y: 0.95, z, rx: 0.025, rz: 0.03, b: [B, 'wr' + s, 0.35] }, { x, y: 0.905, z, rx: 0.0225, rz: 0.028, c: PALE, b: [B, 'wr' + s, 0.65] }, { x, y: 0.875, z, rx: 0.02, rz: 0.026, c: mixHex(PALE, F.skin, 0.5), b: 'wr' + s }, { x, y: 0.856, z, rx: 0.0175, rz: 0.0235, c: F.skin, b: 'ha' + s }], n(14, 8), { cap: 'none', disp: a => 0.002 * Math.max(0, Math.cos(a * 3)) });
    handMesh(r, { x, y: 0.83, z, k, s: 1.02, skin: F.skin, q: q * 0.95, bones: (f, j) => (j ? 'fj' : 'fi') + s + f, palm: 'ha' + s, wrist: 'ha' + s, thumb: 'tb' + s, nail: 0x6e2430, long: 1.12 });
  }

  // ---- throat: ordinary at the top, something else further down, seen only when it stretches
  const nk = outline([[1.523, 0.0425, 0.044, 0.02], [1.51, 0.042, 0.0455, 0.013], [1.49, 0.041, 0.044, 0.008], [1.46, 0.0415, 0.044, 0.008], [1.43, 0.045, 0.046, 0.008], [1.4, 0.055, 0.05, 0.01], [1.36, 0.075, 0.056, 0.01]]), nrows: Ring[] = [], NN = nf(22, 12);
  for (let i = 0; i <= NN; i++) { const y = mix(1.523, 1.36, i / NN); nrows.push({ y, rx: nk(y, 1), rz: nk(y, 2), z: nk(y, 3), b: y > 1.43 ? ['neck', 'head', smooth(1.43, 1.515, y)] : ['chest', 'neck', smooth(1.37, 1.43, y)] }); }
  r.on(SURF.skin, 0.05).loft(nrows, nf(28, 14), { cap: 'none', paint: (_x, y, _z, a) => mixHex(mixHex(F.skin, 0x9a6a5c, 0.25 * Math.max(0, Math.cos(a * 2 + 0.4))), PALE, smooth(1.485, 1.44, y)), disp: (a, y) => { const w = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), l = clamp01((y - 1.38) / 0.18), ten = mix(2.75, 1.75, l); return 0.0046 * Math.exp(-(((w - ten) / 0.2) ** 2)) - 0.0022 * Math.exp(-(((w - ten + 0.4) / 0.25) ** 2)) + (w > 2.95 ? 0.0022 * (0.6 + 0.4 * Math.sin(y * 330)) : 0) + 0.0016 * Math.exp(-(((w - 1.1) / 0.12) ** 2)); } });

  // ---- skull and hair, pulled back hard
  r.on(SURF.skin, 0.05).grid(nf(48, 26), nf(18, 10), (u, v) => { const ph = u * TAU + SEAM[0], th = mix(rim(ph), Math.PI, v ** 0.9); headAt(F, th, ph, p); const [a, b] = faceUvAt(th, ph); return r.vert(p.x, HC.y + p.y, p.z, 0xffffff, 'head', Math.atan2(p.x, -p.z) * 1.7, p.y / 0.05, [a, b]); }, true);
  ears(r, F, HC, F.skin, 'head', 0.95);
  const BUN = V(0, 1.712, 0.092), bd = BUN.clone().sub(HC).normalize(), e1 = V(1, 0, 0), e2 = V().crossVectors(bd, e1), hl = (ph: number) => { const s = Math.sin(ph); return s > 0 ? mix(1.44, 0.76, smooth(0, 0.92, s)) : mix(1.44, 2.3, smooth(0, 0.9, -s)); };
  const scalp = (th: number, ph: number, k: number, out: THREE.Vector3) => { headAt(F, th, ph, out, 0).multiplyScalar(k).add(HC); return out; };
  const hairC = (h: number) => mixHex(HAIR, HAIR_L, h * h * 0.7);
  r.on(SURF.hair, 0.05).grid(nf(60, 30), nf(18, 10), (u, v) => { const ph = u * TAU, h = hl(ph), th = mix(h, Math.PI, v); scalp(th, ph, 1.012 + 0.03 * smooth(0, 0.16, v), p); p2.copy(p).sub(HC).normalize(); const az = Math.atan2(p2.dot(e2), p2.dot(e1)), al = Math.acos(THREE.MathUtils.clamp(p2.dot(bd), -1, 1)); return r.vert(p.x, p.y, p.z, mixHex(HAIR, 0x24140e, 0.25), 'head', az * 2.2, al * 1.7); }, true);
  const dirOf = (d: THREE.Vector3, k: number, out: THREE.Vector3) => { const th = Math.acos(THREE.MathUtils.clamp(-d.z, -1, 1)), ph = Math.atan2(d.y, d.x); return scalp(th, ph, k, out); };
  const LK = n(46, 22); for (let i = 0; i < LK; i++) {
    const ph = i / LK * TAU + 0.05 * Math.sin(i * 5), h = hl(ph) * (1 + 0.03 * Math.sin(i * 11) + 0.02 * Math.sin(i * 4.3)), a = V(Math.sin(h) * Math.cos(ph), Math.sin(h) * Math.sin(ph), -Math.cos(h)), rnd = noise3(i * 1.7, 3, 8), pts: THREE.Vector3[] = [], M = 9, ax = V().crossVectors(a, bd).normalize(), full = a.angleTo(bd);
    for (let j = 0; j <= M; j++) { const t = j / M, d = a.clone().applyAxisAngle(ax, full * t * 0.93), lift = 1.0 + 0.062 * Math.sin(Math.min(1, t * 1.9) * Math.PI * 0.5) + 0.02 * rnd * Math.sin(t * Math.PI); pts.push(dirOf(d, lift, V())); }
    const mid = pts[4].clone().sub(HC).normalize(); lock(r, pts, 0.0125 + 0.004 * rnd, 0.0052, hairC(rnd), 'head', mid, { seg: q > 0.6 ? 6 : 5, tip: 0.6, root: 0.2, tile: 0.028 });
  }
  r.on(SURF.hair, 0.03).ball(BUN.x, BUN.y, BUN.z, 0.036, 0.034, 0.034, 0x24140e, 'head', n(16, 9), n(9, 6)); // the bun: strands wound around a core
  const bz = bd.clone(), bx = V(1, 0, 0), by = V().crossVectors(bz, bx); for (let i = 0; i < 7; i++) {
    const ph0 = i / 7 * TAU, rnd = noise3(i * 3.3, 1, 1), pts: THREE.Vector3[] = [], M = n(24, 14); for (let j = 0; j <= M; j++) { const t = j / M, a = ph0 + t * 3.6, l = mix(-1.05, 1.35, t), rr = 0.0385 + 0.002 * Math.sin(a * 3 + i); pts.push(BUN.clone().addScaledVector(bx, Math.cos(a) * Math.cos(l) * rr).addScaledVector(by, Math.sin(a) * Math.cos(l) * rr).addScaledVector(bz, Math.sin(l) * rr * 0.86)); }
    lock(r, pts, 0.013, 0.0065, hairC(rnd * 1.1), 'head', pts[0].clone().sub(BUN), { seg: q > 0.6 ? 7 : 5, tip: 0.3, root: 0.6, tile: 0.028 });
  }
  for (let i = 0; i < n(26, 10); i++) { // hairs that got away
    const zone = i % 3, k = i % 2 ? 1 : -1, w = noise3(i * 2.1, 5, 2), w2 = noise3(i * 4.3, 9, 4), ph = zone === 0 ? (k > 0 ? 0.25 + w * 0.5 : Math.PI - 0.25 - w * 0.5) : zone === 1 ? -Math.PI / 2 + k * (0.2 + w * 0.7) : Math.PI / 2 + k * w * 0.9, h = hl(ph) + (zone === 2 ? 0.5 + w2 * 1.0 : 0.03), root = scalp(h, ph, 1.03, V()), out = root.clone().sub(HC).normalize(), L = 0.045 + w2 * 0.06;
    const pts = [root, root.clone().addScaledVector(out, 0.012).add(V(0, zone === 2 ? 0.012 : -0.004, 0)), root.clone().addScaledVector(out, 0.02 + w * 0.012).add(V(k * 0.006, zone === 2 ? 0.012 - L * 0.1 : -L * 0.45, zone === 0 ? -0.01 : 0.01)), root.clone().addScaledVector(out, 0.012 + w * 0.02).add(V(k * -0.004, zone === 2 ? 0.004 : -L, zone === 0 ? -0.012 + w2 * 0.02 : 0.016))];
    r.on(SURF.hair, 0.02).tube(curve(pts, 7).map((e, j) => ({ p: e, r: 0.00055 * (1.2 - j / 8), w: 0.0009 * (1.2 - j / 8), c: hairC(w), b: (j < 2 ? 'head' : ['head', 'hair', Math.min(1, j / 6)]) as BoneRef })), 3, out, { cap: false });
  }
  { // yellow pencil through the bun
    const a = BUN.clone().add(V(-0.088, -0.034, 0.012)), b = BUN.clone().add(V(0.083, 0.05, 0.0)), at = (t: number) => a.clone().lerp(b, t), R = 0.0038; r.on(SURF.gloss);
    const seg: [number, number, number][] = [[0, 0.0005, 0x1a1a1e], [0.022, 0.0014, 0x1a1a1e], [0.023, 0.0014, 0xd9b98c], [0.085, R, 0xd9b98c], [0.086, R, 0xb98a2a], [0.86, R, 0xb98a2a], [0.861, R * 1.06, 0xb8bcc0], [0.92, R * 1.06, 0xb8bcc0], [0.921, R, 0xc07a78], [0.985, R, 0xc07a78], [1, R * 0.7, 0xc07a78]];
    r.on(SURF.matte).tube(seg.map(([t, w, c]) => ({ p: at(t), r: w, c, b: 'head' })), 6, UP);
  }

  // ---- the face, cut into six petals that fit back together exactly
  const NP = nf(11, 6), MP = nf(20, 11), wetC = (v: number, u: number) => mixHex(mixHex(0x6a4a68, 0x1a1224, smooth(0.15, 0.95, v)), 0xa8889c, 0.35 * smooth(0.25, 0.0, v) + 0.2 * Math.abs(Math.sin(u * 18 + v * 3)) * (1 - v));
  const pb = (i: number, v: number): BoneRef => { const t = smooth(0.62, 0.3, v), h = smooth(0.93, 1, v); return h > 0 ? ['p' + i, 'head', h] : t > 0 ? ['p' + i, 'q' + i, t] : 'p' + i; };
  for (let i = 0; i < 6; i++) {
    r.on(SURF.skin, 0.05).grid(NP, MP, (u, v) => { const ph = petalAt(i, u, v, p); return r.vert(p.x, HC.y + p.y, p.z, 0xffffff, pb(i, v), Math.atan2(p.x, -p.z) * 1.7, p.y / 0.05, faceUvAt(Math.max(0.004, v * rim(ph)), ph)); }, true);
    const thick = (v: number) => 0.0045 + 0.004 * smooth(0, 0.6, v), inner = (u: number, v: number, out: THREE.Vector3) => { petalAt(i, u, v, out); p2.copy(out).normalize(); const rib = 0.0016 * Math.sin(u * 26 + i) * smooth(0.05, 0.3, v) + 0.0022 * Math.max(0, Math.sin(v * 26)) * (1 - v); const lump = 0.02 * Math.exp(-(((Math.abs(out.x) - 0.031) / 0.0185) ** 2 + ((out.y - 0.006) / 0.017) ** 2)) * (i % 3 === 0 ? 1 : 0); return out.addScaledVector(p2, -(thick(v) + rib + lump)); };
    r.on(SURF.alien, 0.06).grid(NP, MP, (u, v) => { inner(u, v, p); return r.vert(p.x, HC.y + p.y, p.z, wetC(v, u), pb(i, v), u * 1.2, v * 1.8); });
    for (const e of [0, 1]) r.on(SURF.alien, 0.06).grid(1, MP, (u, v) => { if (u < 0.5) petalAt(i, e, v, p); else inner(e, v, p); return r.vert(p.x, HC.y + p.y, p.z, u < 0.5 ? 0x8a4f52 : wetC(v, e), pb(i, v), u * 0.1, v * 1.8); });
    for (let a = 0; a < nf(5, 3); a++) for (let b = 0; b < nf(6, 4); b++) { const v = 0.1 + b / nf(6, 4) * 0.82, u = (a + 0.5 + (b % 2 ? 0.25 : -0.25)) / nf(5, 3); inner(u, v, p); const R = mix(0.0016, 0.0032, v); p2.copy(p).normalize(); r.on(SURF.alien, 0.03).ball(p.x - p2.x * 0.0012, HC.y + p.y - p2.y * 0.0012, p.z - p2.z * 0.0012, R, R, R, mixHex(0xb7a0c0, 0x4a3c64, v), pb(i, v), 5, 3); } // suckers
    const a = i / 6 * TAU + 0.3, ca = Math.cos(a), sa = Math.sin(a), B = 'i' + i; // a second, thinner ring of petals behind the first
    for (const back of [0, 1]) r.on(SURF.alien, 0.05).grid(nf(8, 5), nf(9, 6), (u, v) => { const w = (u - 0.5) * 2, W = 0.6 * Math.sin(Math.PI * Math.min(1, 0.22 + v * 0.55)) * (1 - smooth(0.55, 1, 1 - v) * 0.97), g = a + w * W, R = mix(0.1, 1, v), cup = 0.012 * w * w * (1 - v), z = -0.03 - 0.03 * Math.sin((1 - v) * 1.4) - cup + back * 0.0025; void ca; void sa; return r.vert(Math.cos(g) * 0.05 * R, 1.594 + Math.sin(g) * 0.066 * R, z, mixHex(back ? 0x120c1c : 0x5a4468, 0xc49ab4, back ? 0 : 0.55 * smooth(0.5, 0, v) + 0.25 * Math.max(0, 1 - Math.abs(w) * 6)), B, u, v * 1.2); }, !!back);
  }
  eyes(r, F, HC, nf(18, 11), { lash: 1.1 });
  for (const [s, k] of SIDES) { // round wire glasses would survive this; nothing else about her does
    void s; void k;
  }
  // throat behind the face: stepped rings falling away into her head
  r.on(SURF.alien, 0.05).grid(nf(44, 24), nf(16, 10), (u, v) => { const ph = u * TAU + SEAM[0]; headAt(F, rim(ph), ph, p); const st = v * 5, step = (Math.floor(st) + smooth(0.55, 1, st % 1)) / 5, k = mix(0.965, 0.2, v ** 0.85) * (1 + 0.035 * Math.sin(ph * 14) * smooth(0, 0.3, v)), z = mix(p.z * 0.97, 0.052, step); return r.vert(p.x * k, HC.y + (p.y + 0.011) * k - 0.011 * smooth(0, 0.3, v), z, mixHex(0x3a2a48, 0x060409, smooth(0.05, 0.75, v) * 0.9 + 0.1 * Math.sin(ph * 14)), 'head', u * 6, v * 2); });
  r.on(SURF.matte).ball(0, 1.594, 0.05, 0.02, 0.02, 0.004, 0x000000, 'head', 14, 4);
  for (let i = 0; i < n(56, 24); i++) { // cilia, always feeling for something
    const a = i / n(56, 24) * TAU, R = 0.92 + 0.1 * noise3(i * 1.3, 2, 2), L = 0.45 + 0.35 * noise3(i * 2.9, 7, 1), c = Math.cos(a), s = Math.sin(a), g = 'c' + (Math.floor(((a - 0.4) / TAU * 4 + 4.5)) % 4), at = (t: number) => { const rr = R - L * t * 0.75; return V(c * 0.052 * rr + s * 0.006 * Math.sin(t * 4 + i), 1.594 + s * 0.068 * rr + c * 0.006 * Math.sin(t * 4 + i), -0.03 - 0.034 * Math.sin(t * 1.9) - 0.006 * noise3(i, t * 3, 0)); };
    r.on(SURF.gloss).tube([0, 0.25, 0.5, 0.75, 1].map(t => ({ p: at(t), r: 0.0014 * (1.1 - t * 0.9), c: mixHex(0x4a3a62, 0xd8c0e0, t), b: (t < 0.2 ? 'head' : ['head', g, t]) as BoneRef })), 4, FWD, { cap: false });
  }

  // ---- the other arms
  for (const [s, k] of SIDES) alienArm(r, s, k, n, q);
  for (const [s, k] of SIDES) for (let i = 0; i < 9; i++) { // torn wool where they come through
    const a = i / 9 * TAU + 0.2, R = 0.036, L = 0.045 + 0.025 * noise3(i, k * 3, 4), c = Math.cos(a), sn = Math.sin(a), X = k * 0.075, Y = 1.29; r.on(SURF.wool, 0.04).grid(3, 4, (u, v) => { const w = (u - 0.5) * 0.8 * (1 - v * 0.92), g = a + w, rr = R + 0.004 + v * L * 0.35; void c; void sn; return r.vert(X + Math.cos(g) * rr, Y + Math.sin(g) * rr * 1.25 - v * v * 0.012, 0.104 + v * L * 0.85 - Math.abs(Math.cos(g)) * 0.01, mixHex(COAT, COAT_D, 0.3 + v * 0.5), 'tear' + s, u, v); });
  }
  for (const [s, k] of SIDES) r.on(SURF.matte).ball(k * 0.075, 1.29, 0.104, 0.04, 0.05, 0.012, 0x07050a, 'tear' + s, n(14, 8), 5);

  // ---- register on a clipboard
  const sheet = tileUv(700, 260, 176, 236);
  r.on(SURF.cotton, 0.2).box(0, 1.1, -0.3, 0.2, 0.008, 0.28, 0x5a3f28, 'board'); r.on(SURF.matte).box(0, 1.1055, -0.295, 0.176, 0.003, 0.236, 0xffffff, 'board', 0, 0, 0, (x, _y, z) => sheet(x, z)); r.on(SURF.metal).box(0, 1.111, -0.42, 0.085, 0.01, 0.022, 0xb8bcc4, 'board').box(0, 1.117, -0.415, 0.03, 0.008, 0.012, 0x9aa0a8, 'board');
  const body = r.take();

  // ---- everything that burns
  const tor = (x: number, y: number, z: number, R: number, w: number, bone: string, c: number, flat = false, sy = 1) => r.tube(ringKnots(x, y, z, R, w, n(48, 26), bone, c, flat, sy), 5, flat ? UP : BACK, { cap: false });
  const disc = (y: number, z0: number, z1: number, R0: number, R1: number, bone: string, c0: number, c1: number, rays: number) => r.grid(rays * 2, 3, (u, v) => { const a = u * TAU, st = Math.round(u * rays * 2) % 2; return r.vert(Math.cos(a) * mix(R0, R1, v), y + Math.sin(a) * mix(R0, R1, v), mix(z0, z1, v), mixHex(mixHex(c0, c1, v), 0x000000, st ? 0.55 : 0), bone); });
  tor(0, 1.594, -0.05, 0.06, 0.0036, 'ring', 0xffffff); disc(1.594, -0.049, -0.036, 0.058, 0.043, 'ring', 0x9a9a9a, 0x060608, 40);
  tor(0, 1.594, -0.022, 0.041, 0.0022, 'ringB', 0xd8e0ff); disc(1.594, -0.021, 0.0, 0.04, 0.027, 'ringB', 0x606878, 0x030308, 26);
  tor(0, 1.594, 0.012, 0.024, 0.0016, 'ringC', 0xffffff); disc(1.594, 0.013, 0.03, 0.0235, 0.01, 'ringC', 0x8088a0, 0x000000, 16);
  for (let i = 0; i < 6; i++) for (let b = 0; b < 5; b++) { const v = 0.3 + b * 0.145; petalAt(i, 0.5 + 0.16 * Math.sin(b * 2.4 + i), v, p, 0.885); const R = 0.0011 + 0.0011 * v; r.ball(p.x, HC.y + p.y, p.z, R, R, R, b % 2 ? 0x707070 : 0x303840, pb(i, v), 5, 3); }
  tor(0, 1.2, 0, 0.152, 0.0052, 'bandC', 0xffffff, true, 0.84); tor(0, 1.182, 0, 0.15, 0.0022, 'bandC', 0x808080, true, 0.84); tor(0, 1.218, 0, 0.15, 0.0022, 'bandC', 0x808080, true, 0.84);
  for (const [s, k] of SIDES) {
    tor(k * 0.075, 0.42, 0.09, 0.036, 0.0046, 'band' + s, 0xffffff, true); tor(k * 0.075, 0.404, 0.09, 0.0345, 0.0018, 'band' + s, 0x808080, true); tor(k * 0.075, 0.436, 0.09, 0.0345, 0.0018, 'band' + s, 0x808080, true);
    for (let i = 0; i < 9; i++) { const y = 1.15 - i * 0.13, a = 1.9 + i * 0.7; r.ball(k * 0.075 + Math.sin(a) * 0.029, y, 0.09 + Math.cos(a) * 0.032, 0.0018, 0.004, 0.0018, 0x70787c, y > 0.6 ? 'xa' + s : 'xb' + s, 5, 4); }
  }
  return { r, body, glow: r.take() };
}
const faceUvAt = (th: number, ph: number): [number, number] => { const r = Math.min(1, th / 1.5) ** 0.86 * 0.248; return [0.25 + r * Math.cos(ph), 0.5 + r * 2 * Math.sin(ph)]; };
/** A closed ring of tube knots lying roughly level, tilted by `tilt` (up at the back). */
function ringPath(x: number, y: number, z: number, rx: number, rz: number, n: number, tilt: number): Knot[] { return Array.from({ length: n + 1 }, (_, i) => { const a = i / n * TAU; return { p: V(x + Math.sin(a) * rx, y + Math.cos(a) * rz * tilt, z + Math.cos(a) * rz - 0.03), r: 0.0032, w: 0.0036, c: 0x38151a, b: x < 0 ? 'ftL' : 'ftR' }; }); }
function ringKnots(x: number, y: number, z: number, R: number, w: number, n: number, b: string, c: number, flat: boolean, sy: number): Knot[] { return Array.from({ length: n + 1 }, (_, i) => { const a = (i % n) / n * TAU; return { p: flat ? V(x + Math.sin(a) * R * 1.05, y, z + Math.cos(a) * R * sy) : V(x + Math.sin(a) * R, y + Math.cos(a) * R * sy, z), r: w, c, b }; }); }

/** Two long bones, a wrist with too much travel, and four fingers of four knuckles each. */
function alienArm(r: RigBuilder, s: string, k: number, n: (k: number, min?: number) => number, q: number) {
  const X = k * 0.075, Z = 0.09, u = 'xa' + s, l = 'xb' + s, h = 'xh' + s, g = (y: number, c: number, w: number) => Math.exp(-(((y - c) / w) ** 2));
  const ol = outline([[1.36, 0.02, 0.02, 0], [1.33, 0.034, 0.036, 0], [1.26, 0.043, 0.047, 0], [1.17, 0.036, 0.044, 0.003], [1.02, 0.0265, 0.033, 0.002], [0.86, 0.0185, 0.0225, 0], [0.73, 0.0175, 0.021, 0], [0.655, 0.029, 0.032, 0.002], [0.6, 0.0365, 0.044, 0.007], [0.55, 0.028, 0.032, 0.003], [0.47, 0.024, 0.032, 0], [0.36, 0.0275, 0.0355, -0.003], [0.2, 0.0175, 0.0225, 0], [0.02, 0.0125, 0.0155, 0], [-0.08, 0.013, 0.017, 0], [-0.13, 0.022, 0.027, 0], [-0.17, 0.0165, 0.023, 0], [-0.24, 0.0155, 0.029, 0], [-0.31, 0.0165, 0.039, 0], [-0.36, 0.0165, 0.046, 0], [-0.385, 0.009, 0.042, 0]]);
  const N = n(64, 30), rows: Ring[] = [], col = (y: number) => mixHex(mixHex(PALE, PALE_D, 0.75 * g(y, 0.6, 0.07) + 0.6 * g(y, -0.13, 0.05) + 0.5 * smooth(1.2, 1.34, y)), INK, 0.7 * smooth(0.0, -0.4, y));
  for (let i = 0; i <= N; i++) { const y = mix(1.36, -0.385, i / N); rows.push({ x: X, y, z: Z + ol(y, 3), rx: ol(y, 1), rz: ol(y, 2), c: col(y), b: y > 0.68 ? u : y > 0.52 ? [u, l, smooth(0.68, 0.52, y)] : y > -0.08 ? l : y > -0.18 ? [l, h, smooth(-0.08, -0.18, y)] : h }); }
  r.on(SURF.alien, 0.13).loft(rows, n(22, 11), { paint: (_x, y, _z, a) => mixHex(col(y), 0xb9a2b6, 0.3 * Math.max(0, Math.cos(a * 2 + y * 3)) * noise3(a, y * 5, 3)), disp: (a, y) => {
    const twist = y * 1.6, cord = (c: number, w: number) => Math.exp(-((Math.atan2(Math.sin(a - c), Math.cos(a - c)) / w) ** 2)), mid = 1 - Math.min(1, g(y, 0.6, 0.06) + g(y, -0.13, 0.04)); // tendons slide around the bone
    return mid * (0.0055 * cord(0.4 + twist, 0.2) + 0.0045 * cord(2.7 + twist * 0.7, 0.22) + 0.0035 * cord(-1.7 + twist, 0.16) - 0.003 * cord(1.2 + twist, 0.4)) + 0.009 * g(y, 0.618, 0.025) * cord(0, 0.5) + 0.006 * (g(y, 0.63, 0.02) + g(y, 0.565, 0.018)) * cord(k * 1.57, 0.5) + 0.006 * g(y, -0.125, 0.016) * cord(0.9, 0.5) + (y < -0.22 ? 0.0028 * Math.max(0, Math.cos((a - k * Math.PI / 2) * 9)) * smooth(-0.22, -0.32, y) : 0) + (noise3(a * 2, y * 22, 9) - 0.5) * 0.0035;
  } });
  for (let f = 0; f < 4; f++) {
    const o = f - 1.5, B = [`xf${s}${f}`, `xg${s}${f}`, `xk${s}${f}`], end = [0.215, 0.265, 0.25, 0.185][f], y0 = -0.355, y3 = -0.6 - end * 0.62, zz = (y: number) => Z + o * mix(0.026, 0.037, clamp01((-0.37 - y) / 0.3)), M = n(26, 14), fr: Ring[] = [];
    for (let i = 0; i <= M; i++) { const y = mix(y0, y3, i / M), kn = g(y, -0.372, 0.013) + g(y, -0.49, 0.011) + g(y, -0.6, 0.0095) + 0.75 * g(y, mix(-0.6, y3, 0.55), 0.008), w = mix(0.0088, 0.0046, clamp01((y0 - y) / (y0 - y3))) + 0.0042 * kn; fr.push({ x: X, y, z: zz(y), rx: w, rz: w * 1.02, c: mixHex(mixHex(PALE_D, INK, smooth(-0.38, -0.66, y)), 0x8d7a96, 0.4 * kn), b: y > -0.46 ? (y > -0.366 ? [h, B[0], 0.7] : B[0]) : y > -0.52 ? [B[0], B[1], smooth(-0.46, -0.52, y)] : y > -0.575 ? B[1] : y > -0.625 ? [B[1], B[2], smooth(-0.575, -0.625, y)] : B[2] }); }
    r.on(SURF.alien, 0.07).loft(fr, n(11, 7), { disp: a => 0.0012 * Math.max(0, Math.cos(a - k * Math.PI / 2)) });
    const L = end * 0.46; r.on(SURF.gloss).loft(Array.from({ length: 7 }, (_, i) => { const t = i / 6; return { x: X - k * (0.012 * t * t - 0.002), y: y3 + 0.012 - t * L, z: zz(y3) + o * 0.002 * t, rx: 0.0038 * (1 - t) ** 0.8 + 0.0003, rz: 0.0052 * (1 - t) ** 0.75 + 0.0003, c: mixHex(0x2c2434, 0x08060a, t), b: B[2], sq: 1.7 }; }), n(8, 6)); // nail
  }
  if (q > 0.6) for (let i = 0; i < 5; i++) { const y = 1.1 - i * 0.085; r.on(SURF.shell, 0.05).ball(X, y, Z + ol(y, 2) + 0.001, 0.006, 0.011, 0.007, 0x3a3246, u, 7, 5); } // spines under the skin
}

/** Everything the pose function needs. All 0..1 unless noted. */
export interface ValePose {
  unfold: number; open: number; phase: number; walk: number; chase: number; step: number; reach: number; stun: number; collapse: number;
  book: number; inspect: number; search: number; alert: number; attend: number; headYaw: number; headPitch: number; bands: [number, number, number]; t: number;
  /** what is left of the gaze after the head has turned */ eyeYaw?: number; eyePitch?: number;
  /** clear distance to a wall on her left and right, metres; 0 = nothing within reach */ wall?: [number, number];
  /** metres per second forward and radians per second, for cloth and hair */ speed?: number; turn?: number;
  /** stops her blinking */ stare?: number;
}
export const valePose = (): ValePose => ({ unfold: 0, open: 0, phase: 0, walk: 0, chase: 0, step: 0.6, reach: 0, stun: 0, collapse: 0, book: 0, inspect: 0, search: 0, alert: 0, attend: 1, headYaw: 0, headPitch: 0, bands: [1, 1, 1], t: 0 });

/** Foot path for one leg. While planted the foot moves back exactly as fast as the body moves forward, so it never skates. Returns the foot's pitch, toes up positive. */
export function footAt(out: THREE.Vector3, phase: number, step: number, duty: number, lift: number) {
  const p = phase - Math.floor(phase), H = 0.066;
  if (p < duty) { const t = p / duty, h = smooth(0.6, 1, t); out.z = (t - 0.5) * 2 * duty * step; out.y = H * h; return 0.3 * (1 - smooth(0, 0.16, t)) - 0.62 * h; }
  const s = (p - duty) / (1 - duty), e = s * s * (3 - 2 * s); out.z = mix(duty * step, -duty * step, e); out.y = Math.sin(s * Math.PI) * lift + H * (1 - s) ** 2; return mix(-0.62, 0.3, smooth(0, 0.8, s));
}
/** Pelvis height that lets both legs reach their feet without stretching: she vaults over the planted foot instead of floating. */
export function reachHip(want: number, feet: THREE.Vector3[], leg: number, z: number, side: number) {
  let h = want; for (const f of feet) { const d = (f.z - z) ** 2 + (Math.abs(f.x) - side) ** 2, m = f.y + Math.sqrt(Math.max(0.02, leg * leg * 0.985 - d)) + 0.02, k = 0.014, e = clamp01(0.5 + 0.5 * (m - h) / k); h = mix(m, h, e) - k * e * (1 - e); } return h;
}
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const a = V(), b = V(), c = V(), pole = V(), h2 = V(), dir = V(), palm = V(), iq = new THREE.Quaternion(), foot = [V(), V()], hand = [V(), V()], KN = ['shL', 'shR'], ax = V();
const petalPh = Array.from({ length: 6 }, (_, i) => (SEAM[i] + SEAM[i + 1]) / 2);

export class ValeRig {
  rig: Rig; private hem = new Float32Array(HEM * 2); private hemV = new Float32Array(HEM * 2); private last = 0; private wallK = [0, 0]; private arm = [V(), V()]; private fresh = true;
  constructor(body: THREE.Material, glow: THREE.Material | null, quality: Quality = 'high') {
    const v = valeMesh(quality); this.rig = new Rig(v.r.bonesOnly(), glow ? [[v.body, body], [v.glow, glow]] : [[v.body, body]]); this.pose(valePose());
  }
  /** Turns a hand so its fingers follow `d` and its palm faces `pm`. */
  private hold(name: string, k: number, d: THREE.Vector3, pm: THREE.Vector3, scale = 1) { this.rig.aim(name, d, c.crossVectors(pm, d).multiplyScalar(k), scale); }
  /** Forget cloth and limb momentum after a jump in state. */
  reset() { this.fresh = true; }
  pose(p: ValePose) {
    const g = this.rig, t = p.t, u = p.unfold, C = p.collapse, live = 1 - C, dt = this.fresh ? 0 : Math.min(0.05, Math.max(0, t - this.last)), fresh = this.fresh; this.last = t; this.fresh = false;
    const breathe = Math.sin(t * (1.5 + p.chase * 3.4)) * (0.012 + 0.012 * p.chase + 0.006 * u);
    // sharp, infrequent twitches: stillness then a jolt
    const beat = Math.floor(t * 1.9), since = t * 1.9 - beat, jolt = u * live * (hash(beat) > 0.72 ? Math.exp(-since * 7) * (hash(beat + 9) - 0.5) * 2 : 0);
    const S = p.stun, sh = (s: number) => S * (Math.sin(t * 47 + s * 5) * 0.6 + Math.sin(t * 31 + s * 3) * 0.4), swing = Math.sin(p.phase * TAU), idle = (1 - p.walk) * live;
    const lift = 0.06 + p.chase * 0.13 + u * 0.05, duty = mix(0.62, 0.5, p.chase), pitch = [0, 0], shift = Math.sin(t * 0.37 + 0.6 * Math.sin(t * 0.13));
    SIDES.forEach(([, k], i) => {
      const f = foot[i]; pitch[i] = footAt(f, p.phase + i * 0.5, p.step, duty, lift) * p.walk;
      f.z = f.z * p.walk + (1 - p.walk) * (i ? 0.035 : -0.05) * (1 + u) + p.chase * 0.18; f.y *= p.walk; f.x = k * mix(0.085 - 0.02 * p.walk * (1 - u), 0.13, u) * (1 + S * 0.5); f.y += 0.08;
    });
    const bob = Math.cos(p.phase * Math.PI * 4 + 0.5) * 0.016 * p.walk * (1 + 1.4 * p.chase), legU = mix(0.4, 0.57, u), legL = mix(0.42, 0.62, u);
    g.j('shL').off.y = g.j('shR').off.y = -legU; g.j('anL').off.y = g.j('anR').off.y = -legL;
    const hip = reachHip(mix(0.912, 1.2, u) - p.chase * 0.2 - p.book * 0.12 - p.inspect * 0.3 - S * 0.16 + bob * p.chase - 0.006 * Math.abs(shift) * idle, foot, legU + legL, -p.chase * 0.05, 0.085) * live + 0.13 * C;
    g.rot('root');
    // weight rides over whichever foot is planted; standing, it wanders from one to the other
    const pel = g.j('pelvis'); pel.off.set((swing * (0.026 + 0.02 * p.chase) * p.walk + shift * 0.022 * idle + sh(1) * 0.02) * live, hip, -p.chase * 0.05);
    const pelX = -0.3 * p.chase - 0.05 * u - S * 0.1; g.rot('pelvis', pelX, swing * (0.1 + 0.08 * p.chase) * p.walk, (swing * 0.035 * p.walk + shift * 0.035 * idle) * live + sh(2) * 0.06);
    g.rot('chest', (-0.12 * u - 0.48 * p.chase - 0.28 * p.book - 0.42 * p.inspect - 0.25 * p.reach + breathe + S * 0.35 + 0.05 * p.attend) * live - 0.95 * C, (-swing * (0.13 + 0.1 * p.chase) * p.walk + p.headYaw * 0.25 + jolt * 0.12) * live, (jolt * 0.1 + sh(3) * 0.12 + p.search * wob(t, 2) * 0.06 - swing * 0.03 * p.walk - shift * 0.05 * idle) * live + 0.25 * C, mix(1, 0.8, C));
    g.j('neck').off.y = mix(0.28, 0.31, u); g.j('head').off.y = mix(0.11, 0.24, u) * live + 0.02 * C;
    const lean = p.chase * 0.66 + p.book * 0.3 + p.inspect * 0.42 + p.reach * 0.2, gone = smooth(0.45, 0.8, C), crane = u * (0.12 * wob(t * 0.4, 3));
    g.rot('neck', (-0.22 * u + lean * 0.35 + S * 0.4 + p.headPitch * 0.3) * live, p.headYaw * 0.3 + crane * 0.5, sh(4) * 0.2 + crane, mix(1, 0.3, gone));
    g.rot('head', (p.headPitch * 0.7 + 0.3 * u + lean * 0.75 + S * 0.5) * live - 0.07 * p.attend, p.headYaw * 0.45 + jolt * 0.5 + sh(5) * 0.3 - crane * 0.4, u * (0.1 * wob(t * 0.5, 4) + jolt * 0.5) - crane * 0.8 + p.search * wob(t * 0.8, 1) * 0.35 + sh(6) * 0.4 + 0.02 * shift * idle, mix(1, 0.12, gone));
    g.rot('hair', 0.05 * wob(t * 1.3, 2) + 0.12 * p.chase * wob(t * 6, 1), 0.04 * wob(t * 1.1, 5) - clampA((p.turn ?? 0) * 0.05, 0.25), 0.03 * wob(t, 8));
    this.face(p, t, live, jolt, sh);
    g.rot('bandC', 0, 0, 0, Math.max(0.001, u * live * p.bands[0]));
    g.rot('board', 0.42 + breathe, 0, 0, Math.max(0.001, clamp01(p.attend - u * 3)));
    // legs: shoes stay flat while planted, roll off the toe, and stay put when she is gone
    SIDES.forEach(([s, k], i) => {
      const f = foot[i]; pole.set(k * (0.1 + u * 0.12), 0, -1); g.ik('th' + s, 'sh' + s, 'an' + s, f, pole, true, mix(1, 0.05, C)); g.rot('an' + s);
      const ft = g.j('ft' + s), par = g.j('an' + s); a.set(f.x * (1 + C * 0.3), f.y, f.z - C * 0.62); ft.off.copy(a).sub(par.mp).applyQuaternion(ft.mq.copy(par.mq).invert()).divideScalar(par.ms); if (C < 0.02) ft.off.set(0, 0, 0);
      a.set(1, 0, 0); b.copy(DOWN).applyAxisAngle(a, pitch[i]); c.copy(BACK).applyAxisAngle(a, pitch[i]).applyAxisAngle(UP, k * -0.12); g.aim('ft' + s, b, c, 1 / par.ms);
    });
    this.cloth(p, dt, fresh, pelX, C, jolt, breathe);
    // the arms she arrived with
    SIDES.forEach(([s, k], i) => {
      const h = hand[i], sw = swing * k * p.walk, L = smooth(0.2, 1, u) * live, R = p.attend; palm.set(-k, 0, 0.1); b.copy(DOWN);
      a.set(k * (0.265 + 0.015 * wob(t * 0.7, i) + 0.05 * u), hip - 0.15, -0.05 - sw * 0.2); h.copy(a); // hanging, a little too low
      if (R > 0) { h.lerp(a.set(k * (i ? 0.075 : 0.085), i ? 1.2 + 0.012 * Math.sin(t * 5) * (Math.sin(t * 0.7) > 0 ? 1 : 0) : 1.075, i ? -0.27 + 0.012 * Math.sin(t * 6.3) * (Math.sin(t * 0.7) > 0 ? 1 : 0) : -0.235), R); b.lerp(a.set(-k * 0.45, i ? -0.35 : 0.05, -1), R); palm.lerp(a.set(-k * (i ? 0.5 : 0.1), i ? -1 : 1, 0), R); }
      if (p.chase > 0) { a.copy(g.j('ar' + s).off).applyQuaternion(g.j('chest').mq).add(g.j('chest').mp).add(ax.set(k * 0.05, -0.62, 0.22 - sw * 0.14 + 0.05 * wob(t * 5, i))); h.lerp(a, p.chase); } // they no longer help; they trail
      if (p.inspect > 0 && i) { h.lerp(a.set(0.18, 1.12, -0.62), p.inspect); b.lerp(FWD, p.inspect); palm.lerp(a.set(-0.4, -1, 0), p.inspect); }
      if (p.reach > 0) { h.lerp(a.set(k * 0.16, 1.36, -0.85), p.reach); b.lerp(a.set(k * -0.1, 0.1, -1), p.reach); palm.lerp(a.set(-k * 0.6, -0.7, 0), p.reach); }
      if (S > 0) { h.lerp(a.set(k * 0.5, hip + 0.3 + sh(i) * 0.1, -0.1 + sh(i + 3) * 0.1), S); b.lerp(a.set(k, -0.3 + sh(i), sh(i + 2)), S); }
      if (C > 0) { h.lerp(a.set(k * 0.45, 0.05, -0.35), C); b.lerp(a.set(k * 0.4, -0.1, -1), C); palm.lerp(DOWN, C); }
      g.j('wr' + s).off.y = mix(-0.25, -0.4, L); pole.set(k * 0.6, -0.35, 1); g.ik('ar' + s, 'fo' + s, 'wr' + s, h, pole, false, mix(1, 0.75, C)); g.rot('wr' + s); if (b.lengthSq() < 1e-3) b.copy(DOWN);
      this.hold('ha' + s, k, b, palm, mix(1, 0.02, gone)); g.rot('tb' + s, 0.1 * R, 0, k * -(0.12 + 0.35 * R));
      const relax = 0.2 + 0.05 * wob(t * 0.8, i) + (i ? 0.62 : 0.12) * R - 0.12 * p.reach + 0.25 * p.chase; for (let f = 0; f < 4; f++) { const w = 0.16 * wob(t * 1.5, f + i * 4) * u, cu = relax + f * 0.045 * (1 - R) + w; g.rot(`fi${s}${f}`, (f - 1.5) * -0.05 * (1 + u + p.reach), 0, -k * cu); g.rot(`fj${s}${f}`, 0, 0, -k * (cu * 1.25 + 0.08)); }
    });
    this.reachers(p, t, dt, fresh, live, hip, jolt, sh, duty);
  }
  private face(p: ValePose, t: number, live: number, jolt: number, sh: (n: number) => number) {
    const g = this.rig, o = p.open * live, S = p.stun;
    for (let i = 0; i < 6; i++) {
      const ph = petalPh[i], k = clamp01(o * 1.35 - 0.07 * ((i * 5) % 6)), e = k * k * (3 - 2 * k), fl = 0.07 * wob(t * 1.6, i) + 0.12 * p.reach + S * 0.35 * Math.sin(t * 40 + i * 2) + jolt * 0.2;
      ax.set(Math.sin(ph), -Math.cos(ph), 0); g.axis('p' + i, ax, e * (1.72 + [0.25, 0.1, 0.16, 0.2, 0.3, 0.12][i] + fl) + (1 - e) * (S * 0.05 + 0.012 * Math.max(0, jolt))); g.axis('q' + i, ax, e * (0.42 + 0.16 * wob(t * 1.1, i + 3) + 0.4 * p.reach) + Math.sin(k * Math.PI) * -0.5);
    }
    for (let i = 0; i < 6; i++) { const an = i / 6 * TAU + 0.3, k = clamp01(o * 1.5 - 0.4 - 0.03 * i), e = k * k * (3 - 2 * k); ax.set(Math.sin(an), -Math.cos(an), 0); g.axis('i' + i, ax, e * (1.05 + 0.13 * wob(t * 2.3, i * 1.7) + 0.35 * p.reach + sh(i) * 0.3), Math.max(0.001, smooth(0.05, 0.35, o))); }
    const pulse = 1 + 0.05 * Math.sin(t * 5) + p.reach * 0.22, on = Math.max(0.001, smooth(0.25, 0.8, o)); g.j('ring').off.z = -0.045 - 0.006 * p.reach;
    g.rot('ring', 0, 0, t * 0.35, on * pulse); g.rot('ringB', 0.03 * wob(t, 2), 0.03 * wob(t, 5), -t * 0.6, on * (1 + 0.07 * Math.sin(t * 5 - 0.9))); g.rot('ringC', 0, 0, t * 0.9, on * (1 + 0.12 * Math.sin(t * 5 - 1.8) - 0.25 * p.reach));
    for (let i = 0; i < 4; i++) g.rot('c' + i, 0.4 * wob(t * 2.1, i), 0.4 * wob(t * 2.4, i + 5), 0.25 * wob(t * 1.8, i + 9), Math.max(0.001, smooth(0.1, 0.5, o)));
    // eyes: she blinks one at a time, and not often
    const bt = t / 5.3, bi = Math.floor(bt), bf = (bt - bi) * 5.3 - 1.2 - 2.4 * hash(bi + 3), blink = (x: number) => (1 - (p.stare ?? 0)) * Math.max(0, 1 - Math.abs(x - 0.09) / 0.09), up = clampA(p.eyePitch ?? 0, 0.35), yaw = clampA(p.eyeYaw ?? 0, 0.5);
    SIDES.forEach(([s], i) => { const shut = Math.max(blink(bf - i * 0.11), 0.72 * o); g.rot('ey' + s, up + 0.02 * Math.sin(t * 0.9) - 0.5 * o, yaw + 0.02 * wob(t * 0.8, 1)); g.rot('lu' + s, mix(0.4 + up * 0.6, 0.0, shut)); g.rot('ll' + s, mix(-0.16 + up * 0.3, 0.0, shut)); g.j('br' + s).off.y = 0.02 + 0.002 * p.search - 0.0015 * p.attend; g.rot('br' + s); });
  }
  /** Eight chains of coat and skirt: pushed out by knees, dragged by speed, sprung so they arrive late. */
  private cloth(p: ValePose, dt: number, fresh: boolean, pelX: number, C: number, jolt: number, breathe: number) {
    const g = this.rig, pel = g.j('pelvis'), live = 1 - C, sp = p.speed ?? p.walk * (1 + p.chase * 2.4); iq.copy(pel.mq).invert(); const kx = [0, 0], ky = [0, 0], kz = [0, 0];
    for (let i = 0; i < 2; i++) { a.copy(g.j(KN[i]).mp).sub(pel.mp).applyQuaternion(iq); kx[i] = a.x; ky[i] = -a.y; kz[i] = a.z; }
    const steps = fresh ? 1 : Math.max(1, Math.ceil(dt / 0.017)), h = dt / steps, A = this.hem, W = this.hemV;
    for (let i = 0; i < HEM; i++) {
      const d = hemDir[i]; let need = -0.35;
      for (let j = 0; j < 2; j++) { const drop = Math.max(0.2, ky[j]), pr = kx[j] * d.x + kz[j] * d.z; if (pr > 0) need = Math.max(need, Math.atan2(pr + 0.07 - (0.19 * d.x * d.x + 0.165 * d.z * d.z), Math.min(drop, 0.42))); }
      need *= live; const rest = d.z * pelX + d.z * clampA(sp * 0.07, 0.3) + 0.02 * Math.sin(p.t * 1.1 + i * 1.9) + breathe * 0.6 + jolt * 0.08 * d.x + clampA((p.turn ?? 0) * 0.03, 0.1) * d.x + 0.05 * p.unfold, out = C * [1.3, 1.2, 1.35, 1.25, 1.15, 1.3, 1.25, 1.2][i];
      const t1 = Math.max(rest * live + out, need), t2 = (rest * 0.4 - Math.max(0, need) * 0.55) * live + 0.18 * C;
      if (fresh) { A[i] = t1; A[i + HEM] = t2; W[i] = W[i + HEM] = 0; }
      else for (let s = 0; s < steps; s++) { W[i] += ((t1 - A[i]) * 95 - W[i] * 11) * h; A[i] += W[i] * h; if (A[i] < need) { A[i] = need; W[i] = Math.max(0, W[i]); } W[i + HEM] += ((t2 - A[i + HEM]) * 60 - W[i + HEM] * 7 - W[i] * 9) * h; A[i + HEM] = clampA(A[i + HEM] + W[i + HEM] * h, 0.7); }
      ax.set(-d.z, 0, d.x); g.axis('ha' + i, ax, A[i]); g.axis('hb' + i, ax, A[i + HEM]);
    }
  }
  private reachers(p: ValePose, t: number, dt: number, fresh: boolean, live: number, hip: number, jolt: number, sh: (n: number) => number, duty: number) {
    const g = this.rig, u = p.unfold, S = p.stun, C = p.collapse, grown = smooth(0, 0.45, u) * mix(1, 0.02, smooth(0.35, 0.8, C)), out = smooth(0.3, 1, u), top = hip + 0.36;
    SIDES.forEach(([s, k], i) => {
      const n = wob(t * 0.8, i * 5), cy = p.phase + i * 0.5 + 0.25; let curl = 0.42, arch = 0, spread = 0.1, plant = 0; palm.set(-k, 0, 0.25);
      g.rot('tear' + s, 0, 0, 0, Math.max(0.001, smooth(0.02, 0.3, u) * live));
      h2.set(k * 0.1, top + 0.55, 0.35); // first folded straight up behind her head
      a.set(k * (0.6 + n * 0.05), hip + 0.16 + n * 0.08 + jolt * 0.1, -0.5 + 0.05 * wob(t, i)); if (i) a.y += 0.15; else a.z -= 0.1; h2.lerp(a, out); // then hanging in front like a mantis
      pole.set(k * 1.0, 1.15, 0.7); dir.set(k * -0.12, -1, -0.32);
      if (p.alert > 0) { h2.lerp(a.set(k * 0.72, hip + 0.42 + n * 0.1, -0.78 - (i ? 0.12 : 0)), p.alert * 0.8); dir.lerp(b.set(k * -0.1, -0.35, -1), p.alert * 0.7); palm.lerp(b.set(-k * 0.4, -1, 0), p.alert * 0.6); }
      if (p.search > 0) { h2.lerp(a.set(k * (0.75 + 0.25 * Math.sin(t * 1.4 + i * 2)), hip + 0.5 + 0.3 * Math.sin(t * 1.1 + i * 3), -0.7), p.search * 0.8); dir.lerp(b.set(k * 0.3 * Math.sin(t * 1.2 + i), -0.4, -1), p.search * 0.6); spread += 0.12 * p.search; curl -= 0.2 * p.search; }
      if (p.chase > 0) { // forelimbs: each plants ahead of her and is overtaken, exactly like a foot, on the floor or on a wall within reach
        footAt(a, cy, p.step, duty, 0.3); const d = p.wall?.[i] ?? 0, near = d > 0.25 ? smooth(1.75, 1.35, d) : 0, w = this.wallK[i] = fresh ? near : damp(this.wallK[i], near, 7, dt), air = smooth(0.02, 0.2, a.y); plant = p.chase;
        const z = a.z - 0.62, ly = a.y; b.set(k * 0.5, ly + 0.24, z); a.set(k * (Math.min(d || 1.6, 1.6) - 0.07 - ly * 0.75), hip + 0.32 + 0.1 * Math.sin(cy * TAU), z - 0.1); a.lerp(b, 1 - w); h2.lerp(a, p.chase);
        b.set(k * 0.1, mix(-0.42, 0.3, w) - air * 0.5, -1); dir.lerp(b, p.chase); b.set(k * 0.95 * w, -1 + w * 0.85, 0); palm.lerp(b, p.chase); spread = mix(spread, 0.3, p.chase); curl = mix(curl, 0.02 + 0.3 * air, p.chase); arch = p.chase * (1 - air) * (1 - 0.6 * w); pole.lerp(b.set(k * 1.1, 0.95, 0.35), p.chase);
      }
      if (p.book > 0 && i) { h2.lerp(a.set(0.42 + 0.05 * Math.sin(t * 2.3), 0.62, -0.62), p.book); dir.lerp(b.set(0, -0.8, -0.6), p.book); curl = mix(curl, 0.35 + 0.15 * Math.sin(t * 2.3), p.book); }
      if (p.inspect > 0) { h2.lerp(a.set(k * 0.5, hip + 0.55 + 0.05 * Math.sin(t * 3 + i), -0.6), p.inspect); dir.lerp(b.set(k * -0.5, 0.4, -0.6), p.inspect); spread = mix(spread, 0.3, p.inspect); curl = mix(curl, 0.35 + 0.25 * Math.sin(t * 7 + i), p.inspect); }
      if (p.reach > 0) { const q = Math.sin(Math.min(1, p.reach) * Math.PI * 0.5); h2.lerp(a.set(k * mix(0.95, 0.34, q * q), hip + 0.62 - 0.12 * q, -0.45 - 0.32 * q), p.reach); dir.lerp(b.set(k * -0.35, -0.05, -1), p.reach); palm.lerp(b.set(-k, -0.3, 0), p.reach); spread = mix(spread, 0.3, p.reach); curl = mix(curl, 0.05 + 0.25 * q, p.reach); arch *= 1 - p.reach; }
      if (S > 0) { h2.lerp(a.set(k * 0.95 + sh(i) * 0.12, hip + 0.75 + sh(i + 7) * 0.15, 0.1 + sh(i + 2) * 0.1), S); dir.lerp(b.set(k * 0.4 + sh(i), 1, -0.2 + sh(i + 4)), S); spread = mix(spread, 0.35, S); curl = mix(curl, 0.2 + sh(i) * 0.6, S); }
      if (C > 0) h2.lerp(a.set(k * 0.2, 0.12, 0.1), C);
      const m = this.arm[i]; if (fresh || plant > 0.95) m.copy(h2); else m.lerp(h2, 1 - Math.exp(-(11 + 30 * plant) * dt)); // no pose ever snaps into another
      g.ik('xa' + s, 'xb' + s, 'xh' + s, m, pole, false, Math.max(0.01, grown)); g.rot('band' + s, 0, 0, 0, Math.max(0.001, p.bands[i + 1] * smooth(0.6, 1, u) * live)); this.hold('xh' + s, k, dir, palm);
      for (let f = 0; f < 4; f++) {
        const w = 0.15 * wob(t * 1.7, f * 1.3 + i * 6) * (1 - plant * 0.7) + jolt * 0.35, cu = curl + w, fan = (f - 1.5) * -spread;
        g.rot(`xf${s}${f}`, fan, 0, -k * (cu * 0.7 - 0.55 * arch)); g.rot(`xg${s}${f}`, fan * -0.35, 0, -k * (cu * 0.95 + 0.12 + 0.55 * arch)); g.rot(`xk${s}${f}`, 0, 0, -k * (cu * 0.8 + 0.1 + 0.3 * arch));
      }
    });
  }
  dispose() { this.rig.dispose(); }
}
const clampA = (v: number, m: number) => v > m ? m : v < -m ? -m : v;
