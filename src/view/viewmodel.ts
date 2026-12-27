/** The two stolen devices in Sam's hand: grown, not built. Lives in camera space; every gauge reads directly from State. */
import * as THREE from 'three';
import { T } from '../content/tuning.ts';
import type { EventBody, State, Weapon } from '../game/types.ts';
import { detailMaterial, SURF, type Quality } from './detail.ts';
import { SAM } from './kids.ts';
import { actorMaterial, setProbe } from './lit.ts';
import { curve, V } from './people.ts';
import { clamp01, damp, mix, mixHex, noise3, Rig, RigBuilder, smooth, wob, type Knot, type Ring } from './rig.ts';

const TAU = Math.PI * 2, SHELL = 0x3a322e, SHELL_L = 0xb0a48e, SHELL_D = 0x16120f, STEEL = 0x8d8f94, COPPER = 0x8a5a3a, DARK = 0x0a090c;
/** Lofts are written with +Y down range and +Z up, then laid along -Z. */
const LAY = new THREE.Matrix4().makeRotationX(-Math.PI / 2), UP = V(0, 1, 0), BACK = V(0, 0, 1);
const E = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));
const hoop = (r: RigBuilder, m: THREE.Matrix4, R: number, w: number, c: number, b: string, n = 28, seg = 7, flat = w, sy = 1) => r.tube(Array.from({ length: n + 1 }, (_, i): Knot => { const a = (i % n) / n * TAU; return { p: V(Math.sin(a) * R, Math.cos(a) * R * sy, 0).applyMatrix4(m), r: w, w: flat, c, b }; }), seg, UP.clone().transformDirection(m), { cap: false });
const shell = (y: number, a: number, k = 1) => mixHex(mixHex(SHELL, SHELL_D, 0.25 + 0.6 * noise3(a * 0.8, y * 18, 2)), SHELL_L, k * (0.1 + 0.55 * smooth(0.4, 1, Math.sin(y * 330 + 1.6 * Math.cos(a)))) * smooth(-0.9, 0.9, Math.cos(a)));

/** Sam's right hand closed around a grip leaning back from the origin, and the sleeve it comes out of. */
function hand(r: RigBuilder, q: number) {
  const S = SAM.skin, red = mixHex(S, 0xa04030, 0.3), n = (k: number) => Math.max(5, Math.round(k * q)), lean = (y: number) => -0.012 - y * 0.3;
  // grip: ribbed hide over bone
  r.on(SURF.shell, 0.05).loft([[-0.002, 0.0135, 0.021], [-0.02, 0.0125, 0.0185], [-0.045, 0.0135, 0.0195], [-0.075, 0.0135, 0.019], [-0.1, 0.0145, 0.021], [-0.112, 0.0125, 0.018]].map(([y, rx, rz], i): Ring => ({ y, z: lean(y) + 0.004, rx, rz, c: i > 3 ? SHELL_L : SHELL_D, b: 'o' })), n(14), { disp: (a, y) => 0.0012 * Math.sin(y * 520 + Math.cos(a)) });
  // back of the hand, thumb web, wrist
  r.on(SURF.skin, 0.045).tube([[0.031, -0.108, 0.108, 0.0165, 0.0205], [0.0275, -0.095, 0.088, 0.017, 0.022], [0.0215, -0.076, 0.062, 0.0205, 0.0275], [0.0195, -0.057, 0.038, 0.0215, 0.0325], [0.0235, -0.046, 0.014, 0.0165, 0.035], [0.0265, -0.041, -0.003, 0.0085, 0.033]].map(([x, y, z, t, w]): Knot => ({ p: V(x, y, z), r: t, w, c: S, b: 'o' })), n(16), V(1, 0, 0));
  const nail = (x: number, y: number, z: number, d: THREE.Vector3, w: number) => { const m = new THREE.Matrix4().lookAt(V(), d, UP).setPosition(x, y, z); r.on(SURF.gloss).loft([{ y: 0.0011, rx: w * 0.5, rz: 0.0024 }, { y: 0.0009, rx: w * 0.9, rz: 0.0046 }, { y: 0, rx: w, rz: 0.0054 }].map((e): Ring => ({ ...e, c: mixHex(S, 0xffe6dc, 0.2), b: 'o', sq: 2.8 })), 10, { m: m.multiply(new THREE.Matrix4().makeRotationZ(0)) }); };
  for (let f = 0; f < 3; f++) {
    const y = -0.034 - f * 0.0195, z = lean(y), R = [0.0094, 0.0092, 0.0082][f], path: [number, number, number, number][] = [[0.0275, 0.004, 0.006, 1.02], [0.0285, 0.003, -0.014, 1.04], [0.0255, 0.001, -0.027, 1.12], [0.0145, -0.001, -0.0355, 0.98], [0.0, -0.002, -0.0375, 1.0], [-0.0135, -0.002, -0.033, 1.08], [-0.0215, -0.0015, -0.0215, 0.95], [-0.0225, -0.001, -0.009, 0.9], [-0.0215, -0.0005, -0.001, 0.62]];
    r.on(SURF.skin, 0.045).tube(path.map(([x, dy, dz, k], i): Knot => ({ p: V(x, y + dy, z + dz), r: R * k, w: R * k * 1.02, c: i === 2 || i === 5 ? red : i > 6 ? mixHex(S, 0xc05a4a, 0.2) : S, b: 'o' })), n(10), V(1, 0, 0)); nail(-0.0305 + f * 0.0006, y - 0.001, z - 0.008, V(-1, 0.05, 0.12), 0.0052);
  }
  r.on(SURF.skin, 0.045).tube([[0.0275, -0.016, 0.004, 1.02, 0], [0.029, -0.011, -0.016, 1.03, 0], [0.028, -0.008, -0.033, 1.1, 0.5], [0.0215, -0.0065, -0.047, 0.96, 1], [0.0095, -0.007, -0.0545, 1.02, 1], [-0.0025, -0.0075, -0.054, 0.9, 1], [-0.0095, -0.0075, -0.0505, 0.58, 1]].map(([x, y, z, k, w], i): Knot => ({ p: V(x, y, z), r: 0.0091 * k, w: 0.0092 * k, c: i === 2 || i === 4 ? red : S, b: w === 0 ? 'o' : w === 1 ? 'idx' : ['o', 'idx', w] })), n(10), V(1, 0, 0));
  r.tube([[0.012, -0.058, 0.056, 0.011], [0.0055, -0.038, 0.042, 0.0165], [-0.0055, -0.0215, 0.0285, 0.0148], [-0.0175, -0.0095, 0.012, 0.0112], [-0.0225, -0.0045, -0.006, 0.0112], [-0.0235, -0.002, -0.022, 0.0104], [-0.0225, -0.0005, -0.035, 0.0068]].map(([x, y, z, k], i): Knot => ({ p: V(x, y, z), r: k * 0.92, w: k, c: i === 4 ? red : S, b: i < 2 ? 'o' : 'th' })), n(12), V(1, 0, 0)); nail(-0.0325, -0.001, -0.026, V(-1, 0.22, 0.05), 0.0062);
  // ribbed cuff and jacket sleeve, creased where the wrist bends
  const el = V(0.17, -0.235, 0.42), w0 = V(0.029, -0.1, 0.098), ax = el.clone().sub(w0).normalize(), m = new THREE.Matrix4().compose(w0, new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), ax), V(1, 1, 1)), top = SAM.top, D = mixHex(top, 0x0c0a10, 0.35);
  r.on(SURF.knit, 0.03).loft([[-0.002, 0.021, 0.0235, DARK], [0.0, 0.0255, 0.028, D], [-0.006, 0.0275, 0.0305, D], [-0.032, 0.0295, 0.032, D], [-0.038, 0.031, 0.034, D]].map(([y, rx, rz, c]): Ring => ({ y, rx, rz, c, b: 'o' })), n(22), { m, cap: 'none', disp: a => 0.0007 * Math.sin(a * 22) });
  r.on(SURF.cotton, 0.04).loft(Array.from({ length: n(26) + 1 }, (_, i): Ring => { const t = i / n(26); return { y: -0.034 - t * 0.36, rx: mix(0.034, 0.05, smooth(0, 0.6, t)), rz: mix(0.037, 0.054, smooth(0, 0.6, t)), c: mixHex(top, D, 0.4 * noise3(i, 2, 3)), b: 'o' }; }), n(22), { m, cap: 'none', disp: (a, y) => { const t = clamp01((-y - 0.034) / 0.12); return 0.0042 * Math.sin(y * 230 + 2.3 * Math.sin(a + 1)) * (1 - t * 0.6) + 0.006 * (noise3(a * 2, y * 26, 7) - 0.5); } });
}

function base() { return new RigBuilder().bone('o', null, 0, 0, 0).bone('idx', 'o', 0.028, -0.009, -0.028).bone('th', 'o', 0.0, -0.03, 0.036); }
interface Gun { rig: Rig; glass: THREE.Mesh; fills: THREE.Mesh[]; group: THREE.Group }
const AXIS = 0.026; // height of the bore above the grip

function caster(q: number) {
  const r = base(), n = (k: number) => Math.max(5, Math.round(k * q)), y0 = AXIS; hand(r, q); r.bone('bead', 'o', 0, y0, -0.158);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; r.bone('p' + i, 'o', Math.sin(a) * 0.0265, y0 + Math.cos(a) * 0.0265, -0.152); }
  const m = E(0, y0, 0).multiply(LAY);
  // a chambered shell that narrows to a throat and opens like an ear
  const prof = [[-0.074, 0.012], [-0.07, 0.02], [-0.058, 0.0258], [-0.035, 0.0285], [-0.005, 0.0282], [0.025, 0.0255], [0.055, 0.0205], [0.082, 0.0165], [0.1, 0.0165], [0.12, 0.0195], [0.14, 0.0245], [0.154, 0.0285]], N = n(46), at = (y: number) => { let j = 0; while (j < prof.length - 2 && y > prof[j + 1][0]) j++; const t = clamp01((y - prof[j][0]) / (prof[j + 1][0] - prof[j][0])); return mix(prof[j][1], prof[j + 1][1], t * t * (3 - 2 * t) * 0.5 + t * 0.5); };
  r.on(SURF.shell, 0.045).loft(Array.from({ length: N + 1 }, (_, i): Ring => { const y = mix(0.154, -0.074, i / N), k = at(y); return { y, rx: k * 0.94, rz: k * 1.04, b: 'o' }; }), n(30), { m, cap: 'bottom', paint: (_x, _y, z, a) => { const slit = Math.abs(Math.abs(Math.sin(a)) - 0.98) < 0.06 && Math.cos(a) > -0.25 && z > -0.03 && z < 0.055 && Math.sin(z * 420) > 0.35; return slit ? 0x050508 : shell(z, a); }, disp: (a, y) => 0.0011 * Math.sin(y * 330 + 1.6 * Math.cos(a)) * smooth(-0.07, -0.05, y) * smooth(0.09, 0.05, y) - 0.0045 * Math.exp(-(((a > Math.PI ? a - TAU : a) / 0.3) ** 2)) * smooth(-0.045, -0.03, y) * smooth(0.075, 0.06, y) + 0.0022 * Math.max(0, Math.cos(a * 6)) * smooth(0.095, 0.14, y) });
  r.on(SURF.shell, 0.04).loft([[0.154, 0.0275, SHELL_D], [0.146, 0.023, 0x141016], [0.13, 0.016, 0x0e0b12], [0.112, 0.0085, DARK], [0.108, 0.001, DARK]].map(([y, k, c]): Ring => ({ y, rx: k, rz: k, c, b: 'o' })), n(26), { m, cap: 'none' });
  // brushed collars grown over by the shell
  r.on(SURF.metal, 0.05); for (const [y, k, w, f] of [[0.09, 0.0178, 0.0026, 0.007], [0.0755, 0.019, 0.0016, 0.0022], [-0.0605, 0.0262, 0.0022, 0.0048]]) hoop(r, E(0, y0, -y), k, w, STEEL, 'o', n(30), 7, f);
  for (let i = 0; i < 3; i++) { const a = 0.9 + i * 2.1, p = (y: number, k: number) => V(Math.sin(a + y * 5) * at(y) * k, y0 + Math.cos(a + y * 5) * at(y) * k, -y); r.tube(Array.from({ length: 9 }, (_, j) => { const y = mix(0.085, 0.15, j / 8); return { p: p(y, 1.06), r: 0.0015, w: 0.0026, c: STEEL, b: 'o' }; }), 5, V(Math.sin(a), Math.cos(a), 0)); }
  // six petals around the mouth. The same shape as her face, once you have seen it
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU, c = Math.cos(a), s = Math.sin(a), at2 = (u: number, v: number, o: number) => { const w = (u - 0.5) * 2, W = 0.0152 * Math.sin(Math.PI * (0.24 + 0.66 * v)) * (1 - v ** 5), t = w * W, d = 0.0275 + v * 0.0135 + 0.004 * Math.sin(v * 3) - w * w * 0.0035 * (1 - v) - o, z = -0.151 - v * 0.05; return V(s * d + c * t, y0 + c * d - s * t, z); };
    for (const o of [0, 0.0022]) r.on(o ? SURF.alien : SURF.shell, 0.035).grid(n(8), n(9), (u, v) => { const p = at2(u, v, o * (1 - v * 0.8) + 0.0006 * Math.sin(v * 30)); return r.vert(p.x, p.y, p.z, o ? mixHex(0x33283c, 0x7a6486, v * 0.6) : mixHex(shell(v * 0.05 + i, u * 6, 0.7), SHELL_L, 0.55 * smooth(0.6, 1, v) + 0.4 * smooth(0.75, 1, Math.abs(u - 0.5) * 2)), 'p' + i, u, v); }, !o);
    r.on(SURF.metal).tube([0.02, 0.25, 0.5, 0.72].map(v => ({ p: at2(0.5, v, -0.0012), r: 0.0011, w: 0.0018, c: STEEL, b: 'p' + i })), 5, V(s, c, 0));
  }
  // the gauge faces whoever is holding it
  const G = E(0, y0 + 0.0165, 0.0775, -0.56); r.on(SURF.metal, 0.05); hoop(r, G, 0.0185, 0.0024, STEEL, 'o', n(34), 7, 0.004); hoop(r, G.clone().multiply(E(0, 0, -0.004)), 0.0205, 0.0032, mixHex(STEEL, DARK, 0.5), 'o', n(34), 6);
  r.on(SURF.gloss).loft([{ y: -0.001, rx: 0.0175, rz: 0.0175, c: 0x06080c, b: 'o' }, { y: -0.004, rx: 0.0205, rz: 0.0205, c: SHELL_D, b: 'o' }, { y: -0.026, rx: 0.0225, rz: 0.021, c: SHELL, b: 'o' }], n(26), { m: G.clone().multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)) });
  r.on(SURF.metal); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, p = V(Math.sin(a) * 0.0152, Math.cos(a) * 0.0152, 0.0006).applyMatrix4(G), p2 = V(Math.sin(a) * 0.0165, Math.cos(a) * 0.0165, 0.0006).applyMatrix4(G); r.tube([{ p, r: 0.0003, c: 0x9aa0a8, b: 'o' }, { p: p2, r: 0.0003 }], 3, BACK); }
  r.on(SURF.metal).tube([[0.002, -0.004, -0.0445], [0.0015, -0.012, -0.0475], [0.001, -0.02, -0.0445]].map(([x, y, z]) => ({ p: V(x, y, z), r: 0.0016, w: 0.0034, c: STEEL, b: 'idx' })), 6, BACK); // trigger
  r.on(SURF.shell, 0.04).tube(curve([V(0, 0.004, -0.066), V(0, -0.012, -0.073), V(0, -0.029, -0.066), V(0, -0.035, -0.045), V(0, -0.031, -0.024)], 14).map(p => ({ p, r: 0.0024, w: 0.0038, c: SHELL, b: 'o' })), 7, BACK);
  const body = r.take(); // ---- light
  r.ball(0, y0, -0.158, 0.0068, 0.0068, 0.0068, 0xffffff, 'bead', 14, 9); hoop(r, E(0, y0, -0.136), 0.0165, 0.0009, 0xb0b0b0, 'o', 30, 5); hoop(r, E(0, y0, -0.12), 0.0105, 0.0008, 0x707070, 'o', 24, 5);
  for (const k of [-1, 1]) for (let i = 0; i < 5; i++) { const y = 0.012 - i * 0.0149, R = at(-y) * 0.94, a = k * 1.32; r.ball(Math.sin(a) * (R + 0.0002), y0 + Math.cos(a) * R * 1.1, y, 0.0014, 0.0048, 0.0021, 0x9a9a9a, 'o', 7, 5); }
  r.ball(0, 0, 0.0004, 0.0032, 0.0032, 0.0012, 0xffffff, 'o', 12, 5, undefined, { m: G });
  return { r, body, glow: r.take(), gauge: G, muzzle: 0.19 };
}

function driver(q: number) {
  const r = base(), n = (k: number) => Math.max(5, Math.round(k * q)), y0 = AXIS + 0.004; hand(r, q); r.bone('core', 'o', 0, y0, -0.137); for (const s of ['cL', 'cR', 'cB']) r.bone(s, 'o', s === 'cL' ? -0.024 : s === 'cR' ? 0.024 : 0, s === 'cB' ? y0 - 0.022 : y0, -0.075);
  const m = E(0, y0, 0).multiply(LAY), prof = [[-0.082, 0.013], [-0.078, 0.022], [-0.064, 0.0275], [-0.03, 0.031], [0.01, 0.031], [0.045, 0.0285], [0.07, 0.026], [0.082, 0.0225]], at = (y: number) => { let j = 0; while (j < prof.length - 2 && y > prof[j + 1][0]) j++; return mix(prof[j][1], prof[j + 1][1], clamp01((y - prof[j][0]) / (prof[j + 1][0] - prof[j][0]))); }, N = n(34);
  // a ribcage of shell closed around a dark barrel
  r.on(SURF.shell, 0.05).loft(Array.from({ length: N + 1 }, (_, i): Ring => { const y = mix(0.082, -0.082, i / N), k = at(y); return { y, rx: k, rz: k * 0.92, b: 'o', sq: 2.5 }; }), n(32), { m, paint: (_x, _y, z, a) => { const gap = Math.sin(z * 300 + Math.abs(Math.sin(a)) * 2) < -0.72 && z < 0.05 && z > -0.07; return gap ? 0x08070a : shell(z * 0.8 + 3, a, 0.8); }, disp: (a, y) => { const s = Math.sin(-y * 300 + Math.abs(Math.sin(a)) * 2); return (s < -0.55 ? -0.0028 : 0.0013 * s) * smooth(-0.075, -0.055, y) * smooth(0.075, 0.06, y) - 0.004 * smooth(0.75, 0.95, Math.cos(a)) * smooth(-0.07, -0.06, y) * smooth(0.04, 0.03, y); } });
  r.on(SURF.metal, 0.05); hoop(r, E(0, y0, -0.083), 0.0232, 0.0034, STEEL, 'o', n(34), 8, 0.007); hoop(r, E(0, y0, 0.071), 0.0252, 0.0022, STEEL, 'o', n(30), 6, 0.004);
  r.loft([[0.086, 0.02, STEEL], [0.092, 0.0185, STEEL], [0.094, 0.0165, 0x3a3a40], [0.094, 0.012, DARK], [0.086, 0.009, DARK]].map(([y, k, c]): Ring => ({ y, rx: k, rz: k, c, b: 'o' })), n(28), { m, cap: 'bottom' });
  for (let i = 0; i < 5; i++) hoop(r, E(0, y0, -0.097 - i * 0.0052), 0.0098 - i * 0.0009, 0.0016, COPPER, 'o', n(22), 6);
  // three tusks hold the core without touching it
  for (const [b, a] of [['cL', -1.75], ['cR', 1.75], ['cB', Math.PI]] as const) {
    const s = Math.sin(a), c = Math.cos(a), P = (d: number, z: number, t = 0) => V(s * d + c * t, y0 + c * d - s * t, -z), up = V(s, c, 0);
    r.on(SURF.shell, 0.04).tube([[0.0235, 0.066, 0.0075], [0.031, 0.082, 0.0082], [0.038, 0.102, 0.0078], [0.0415, 0.124, 0.0068], [0.04, 0.146, 0.0055], [0.0335, 0.166, 0.004], [0.0235, 0.181, 0.0022], [0.0155, 0.189, 0.0006]].map(([d, z, w], i): Knot => ({ p: P(d, z), r: w * 0.8, w, c: mixHex(shell(z, i, 0.6), i > 4 ? SHELL_L : SHELL_D, i > 4 ? 0.55 : 0.1), b })), n(12), up, { ridge: 0.09 });
    r.on(SURF.metal).tube([[0.0265, 0.084, 0.0024], [0.031, 0.104, 0.0024], [0.0345, 0.126, 0.0021], [0.0335, 0.147, 0.0017], [0.0285, 0.163, 0.0011]].map(([d, z, w]): Knot => ({ p: P(d - 0.0015, z), r: w, w: w * 1.5, c: COPPER, b })), 6, up); hoop(r, E(s * 0.0335, y0 + c * 0.0335, -0.089, 0.5 * c, -0.5 * s), 0.0082, 0.0016, STEEL, b, n(18), 6, 0.003);
  }
  // two cells on top, one per shot, with feeds to the coil
  for (const k of [-1, 1]) {
    const x = k * 0.0145, y = y0 + 0.0315; r.on(SURF.metal, 0.05);
    for (const [z, d] of [[0.052, 1], [-0.026, -1]]) r.loft([[0.006, 0.0085], [0.005, 0.0108], [-0.004, 0.0112], [-0.0065, 0.0092], [-0.0065, 0.004]].map(([yy, w]): Ring => ({ y: yy * d, rx: w, rz: w, c: STEEL, b: 'o' })), n(18), { m: E(x, y, z).multiply(LAY) });
    r.on(SURF.shell, 0.03).tube([[0, -0.027, 0.0065], [0, -0.04, 0.006], [0, -0.056, 0.0045], [-0.0045, -0.076, 0.0035], [-0.008, -0.09, 0.0028]].map(([dx, z, w], i): Knot => ({ p: V(x + k * dx, y - i * i * 0.0011, z), r: w * 0.7, w: w * 0.7, c: mixHex(0x2a2228, SHELL, i / 5), b: 'o' })), n(9), UP); r.on(SURF.metal).tube([[0.0112, 0.05], [0.0112, -0.024]].map(([, z]) => ({ p: V(x + k * 0.0112, y - 0.002, z), r: 0.0011, w: 0.0018, c: STEEL, b: 'o' })), 5, V(1, 0, 0)).tube([[0.05], [-0.024]].map(([z]) => ({ p: V(x - k * 0.0112, y - 0.002, z), r: 0.0011, w: 0.0018, c: STEEL, b: 'o' })), 5, V(1, 0, 0));
  }
  r.on(SURF.metal).tube([[0.002, -0.003, -0.0445], [0.0015, -0.012, -0.0475], [0.001, -0.02, -0.0445]].map(([x, y, z]) => ({ p: V(x, y, z), r: 0.0016, w: 0.0034, c: STEEL, b: 'idx' })), 6, BACK);
  r.on(SURF.shell, 0.04).tube(curve([V(0, 0.004, -0.066), V(0, -0.012, -0.073), V(0, -0.029, -0.066), V(0, -0.035, -0.045), V(0, -0.031, -0.024)], 14).map(p => ({ p, r: 0.0024, w: 0.0038, c: SHELL, b: 'o' })), 7, BACK);
  const body = r.take(); // ---- light
  r.geo(new THREE.IcosahedronGeometry(0.0088, 1), E(0, y0, -0.137), 0xffffff, 'core'); hoop(r, E(0, y0, -0.137, 0.5, 0.4), 0.0145, 0.0008, 0x9a9a9a, 'core', 26, 4); hoop(r, E(0, y0, -0.137, 1.7, 0.2, 0.8), 0.0175, 0.0006, 0x606060, 'core', 26, 4);
  r.ball(0, y0, -0.092, 0.0088, 0.0088, 0.0015, 0x808080, 'o', 16, 4); for (let i = 0; i < 6; i++) for (const k of [-1, 1]) { const z = -0.048 + i * 0.0209, R = at(-z); r.ball(k * (R + 0.0002 - 0.002), y0 - 0.004, z, 0.0008, 0.0055, 0.0011, 0x343434, 'o', 6, 4); }
  return { r, body, glow: r.take(), y: y0 + 0.0315, muzzle: 0.19 };
}

export class ViewModel {
  readonly group = new THREE.Group();
  private mat: THREE.MeshStandardMaterial; private glow = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }); private full = new THREE.MeshBasicMaterial(); private part = new THREE.MeshBasicMaterial(); private arc = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  private glass = actorMaterial({ color: 0xbfd8e6, transparent: true, opacity: 0.2, roughness: 0.06, metalness: 0, depthWrite: false });
  private guns: Record<Weapon, Gun>; private gauge: THREE.Mesh; private gaugeN: number;
  private shown: Weapon | null = null; private raise = 0; private click = 0; private flash = 0; private pull = 0; private ping = 0; private wasReady = true; private wasCharges = 2; private run = 0; private c = new THREE.Color();
  // springs: [offset, velocity] for push back, climb and roll, and for the lag behind the view
  private kick = [0, 0]; private climb = [0, 0]; private roll = [0, 0]; private sx = [0, 0]; private sy = [0, 0]; private last = new THREE.Vector2();
  constructor(quality: Quality = 'high') {
    const q = quality === 'high' ? 1 : quality === 'standard' ? 0.8 : 0.6, e = caster(q), p = driver(q); this.mat = detailMaterial({}, quality);
    const make = (g: { r: RigBuilder; body: THREE.BufferGeometry; glow: THREE.BufferGeometry }, glass: THREE.BufferGeometry): Gun => { const rig = new Rig(g.r, [[g.body, this.mat], [g.glow, this.glow]], 3), gl = new THREE.Mesh(glass, this.glass), group = new THREE.Group(); gl.renderOrder = 2; group.add(rig.group, gl); group.visible = false; this.group.add(group); return { rig, glass: gl, fills: [], group }; };
    const tubes = new THREE.BufferGeometry(), cy = new THREE.CylinderGeometry(0.0098, 0.0098, 0.076, 20, 1, true).rotateX(Math.PI / 2), P: number[] = [], Nn: number[] = [], I: number[] = []; for (const k of [-1, 1]) { const b = P.length / 3, cp = cy.attributes.position, cn = cy.attributes.normal; for (let i = 0; i < cp.count; i++) { P.push(cp.getX(i) + k * 0.0145, cp.getY(i) + p.y, cp.getZ(i) + 0.013); Nn.push(cn.getX(i), cn.getY(i), cn.getZ(i)); } for (let i = 0; i < cy.index!.count; i++) I.push(b + cy.index!.getX(i)); } cy.dispose(); tubes.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); tubes.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); tubes.setIndex(I);
    const dome = new THREE.SphereGeometry(0.0182, 24, 8, 0, TAU, 0, 0.75).rotateX(Math.PI / 2).translate(0, 0, -0.0118).applyMatrix4(e.gauge);
    this.guns = { echo: make(e, dome), pulse: make(p, tubes) };
    const seg = new THREE.RingGeometry(0.0072, 0.0138, 60, 1, Math.PI / 2, -TAU); this.gaugeN = seg.index!.count; this.gauge = new THREE.Mesh(seg.applyMatrix4(e.gauge).translate(0, 0.0004, 0.0008), this.arc); this.guns.echo.group.add(this.gauge);
    for (const k of [-1, 1]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.07, 12).rotateX(Math.PI / 2).translate(0, 0, -0.035), this.full); m.position.set(k * 0.0145, p.y, 0.048); this.guns.pulse.group.add(m); this.guns.pulse.fills.push(m); }
    this.group.traverse(o => { o.frustumCulled = false; o.castShadow = false; });
  }
  setLight(l: THREE.Color) { this.c.copy(l).multiplyScalar(0.9).addScalar(0.035); setProbe(this.mat, this.c); setProbe(this.glass, this.c); }
  /** World position of the muzzle. Call after the camera's matrices are current. */
  muzzle(out: THREE.Vector3) { const g = this.guns[this.shown ?? 'echo'].group; g.updateWorldMatrix(true, false); return out.set(0, AXIS, -0.19).applyMatrix4(g.matrixWorld); }
  onEvent(e: EventBody) {
    if (e.type === 'echo') { this.kick[1] += 0.75; this.climb[1] += 2.6; this.roll[1] -= 1.2; this.flash = 1; this.pull = 1; }
    else if (e.type === 'pulse') { this.kick[1] += 1.7; this.climb[1] += 6.2; this.roll[1] += (e.to.x * 7.3) % 1 > 0.5 ? 3 : -3; this.flash = 1.4; this.pull = 1; }
    else if (e.type === 'emptyClick') { this.click = this.pull = 1; this.climb[1] -= 0.5; }
    else if (e.type === 'restored') { this.raise = this.flash = this.click = this.pull = this.ping = 0; this.shown = null; for (const s of [this.kick, this.climb, this.roll, this.sx, this.sy]) s[0] = s[1] = 0; }
  }
  update(s: State, dt: number, time: number, bob = 0) {
    const p = s.player, want = p.hidden || s.phase !== 'play' ? null : p.weapon, h = Math.min(dt, 0.033);
    if (want !== this.shown) { this.raise = Math.max(0, this.raise - dt * 5.5); if (this.raise === 0) this.shown = want; } else this.raise = Math.min(1, this.raise + dt * 2.3);
    this.group.visible = this.shown !== null; if (!this.shown) { this.last.set(p.yaw, p.pitch); return; }
    for (const w of ['echo', 'pulse'] as const) this.guns[w].group.visible = this.shown === w;
    const spring = (a: number[], k: number, c: number, to = 0) => { for (let i = 0; i < 2; i++) { a[1] += ((to - a[0]) * k - a[1] * c) * h / 2; a[0] += a[1] * h / 2; } };
    spring(this.kick, 210, 17); spring(this.climb, 150, 13); spring(this.roll, 170, 13); this.flash = damp(this.flash, 0, 6, dt); this.click = damp(this.click, 0, 14, dt); this.pull = damp(this.pull, 0, 9, dt); this.ping = damp(this.ping, 0, 4, dt); this.run = damp(this.run, p.sprinting ? 1 : 0, 7, dt);
    let dy = p.yaw - this.last.x; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const dp = p.pitch - this.last.y; this.last.set(p.yaw, p.pitch); const cl = THREE.MathUtils.clamp, turn = dt > 0 ? 1 / Math.max(dt, 0.004) : 0;
    spring(this.sx, 120, 15, cl(dy * turn * 0.022, -0.09, 0.09)); spring(this.sy, 120, 15, cl(dp * turn * 0.02, -0.07, 0.07));
    // up from the hip with a small overshoot; low and across the body at a run
    const x = this.raise, u = 1 - (1 - (1 - x) ** 3) - 0.09 * Math.sin(x * Math.PI) * x, R = this.run, walk = clamp01(p.speed / 1.6), g = this.group, sb = Math.sin(bob), cb = Math.cos(bob), br = Math.sin(time * 1.35), hush = p.crouched ? 0.5 : 1;
    g.position.set(0.182 + this.sx[0] * 0.5 + cb * (0.0075 + 0.013 * R) * walk * hush - R * 0.05, -0.168 - u * 0.24 - Math.abs(sb) * (0.009 + 0.015 * R) * walk * hush + br * 0.0022 - R * 0.045 - this.click * 0.003, -0.355 + this.kick[0] + R * 0.035 + u * 0.06);
    g.rotation.set(this.climb[0] - u * 0.95 - this.sy[0] * 1.1 - R * 0.34 + br * 0.006 + sb * 0.012 * walk, 0.085 + this.sx[0] * 1.2 + R * 0.62 + 0.004 * wob(time * 0.6, 3) + cb * 0.02 * R, this.roll[0] * 0.7 + this.sx[0] * 0.9 + u * 0.35 + R * 0.28 - this.click * 0.04 + cb * 0.012 * walk);
    const gun = this.guns[this.shown], rig = gun.rig, fl = this.flash, squeeze = this.pull; rig.rot('o'); rig.rot('idx', 0, 0.28 * squeeze, 0); rig.rot('th', 0.02 * Math.sin(time * 0.8), 0, 0.03 * squeeze);
    this.glow.color.setRGB(0.3 + fl * 1.1 + this.ping * 0.6, 1.05 + fl * 1.7 + this.ping * 0.9, 2.1 + fl * 2.2 + this.ping);
    if (this.shown === 'echo') {
      const full = 1 - clamp01(p.echoCooldown / T.echo.cooldown), ready = full >= 1; if (ready && !this.wasReady) this.ping = 1; this.wasReady = ready;
      // the arc fills clockwise; dim while it does, bright and complete when it can speak again
      this.gauge.geometry.setDrawRange(0, Math.floor(this.gaugeN * full / 6) * 6); this.arc.color.setRGB(0.35, 1.2, 1.7).multiplyScalar(ready ? 1.25 + this.ping : 0.32);
      const open = mix(-0.34, 0.1, full * full) + 0.03 * wob(time * 0.9, 1) + fl * 0.75; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; rig.axis('p' + i, ax.set(Math.cos(a), -Math.sin(a), 0), open + 0.035 * wob(time * 1.3, i * 2)); }
      rig.rot('bead', 0, 0, 0, mix(0.3, 1, full) * (1 + 0.07 * Math.sin(time * 5)) + fl * 1.1);
    } else {
      if (p.pulseCharges > this.wasCharges) this.ping = 1; this.wasCharges = p.pulseCharges; const n = p.pulseCharges, grip = n > 0 ? 0.05 : -0.1;
      for (const [b, a] of [['cL', -1.75], ['cR', 1.75], ['cB', Math.PI]] as const) rig.axis(b, ax.set(Math.cos(a), -Math.sin(a), 0), grip * (1 + 0.25 * wob(time * 1.1, a)) + fl * 0.3);
      rig.rot('core', time * 1.4, time * 2.1, 0, (n > 0 ? 0.8 + 0.2 * n : 0.42) * (1 + 0.05 * Math.sin(time * 9)) + fl * 0.9);
      // two cells: solid when charged, a growing dim column while one recovers, an empty glass otherwise
      gun.fills.forEach((m, i) => { const on = n > i, f = on ? 1 : n === i ? clamp01(p.pulseRecharge / T.pulse.recharge) : 0; m.scale.set(on ? 1 : 0.7, on ? 1 : 0.7, Math.max(0.015, f)); m.material = on ? this.full : this.part; });
      this.full.color.setRGB(0.35, 1.15, 2.1).multiplyScalar(1 + this.ping * 0.8 + 0.06 * Math.sin(time * 7)); this.part.color.setRGB(0.05, 0.16, 0.34).multiplyScalar(1 + 0.4 * Math.sin(time * 10));
    }
  }
  dispose() { this.group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); for (const g of Object.values(this.guns)) g.rig.dispose(); for (const m of [this.mat, this.glow, this.full, this.part, this.arc, this.glass]) m.dispose(); }
}
const ax = V();
