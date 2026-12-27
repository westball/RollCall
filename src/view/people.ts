/** Anatomy shared by Ms. Vale and the students: sculpted heads with painted faces, eyes that blink, hands with fingers, hair in locks. */
import * as THREE from 'three';
import { SURF } from './detail.ts';
import { clamp01, mix, mixHex, noise3, smooth, type BoneRef, type Knot, type Ring, type RigBuilder } from './rig.ts';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const G = (x: number, y: number, cx: number, cy: number, sx: number, sy: number) => Math.exp(-(((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2));

/** Half sizes of the skull and the few measurements that make one face different from another. Metres, relative to the head centre. */
export interface Face {
  w: number; h: number; d: number; jaw: number; flat: number; s: number; // s scales the features
  eyeX: number; eyeY: number; eyeR: number; nose: number; noseW: number; brow: number; cheek: number; lip: number; lipW: number; chin: number;
  skin: number; lipC: number; browC: number; iris: number; blush: number; age?: number; freckles?: boolean;
}
/** Point on the head, th = angle away from the face axis, ph = around it (0 = her left is +x, up = +90 deg). Faces -Z. */
export function headAt(f: Face, th: number, ph: number, out: THREE.Vector3, features = 1) {
  const st = Math.sin(th), ct = Math.cos(th), dx = st * Math.cos(ph), dy = st * Math.sin(ph), low = clamp01(-dy);
  let x = f.w * dx, y = f.h * dy, z = ct > 0 ? -f.d * ct ** (f.flat * (1 - 0.42 * low)) : -f.d * ct;
  x *= 1 - f.jaw * smooth(0.05, 1, low) + 0.07 * Math.exp(-(((low - 0.72) / 0.2) ** 2)) - 0.05 * smooth(0.3, 0.9, dy); // jaw narrows to a squared chin
  if (z > 0) { z *= 1 + 0.1 * Math.exp(-(((dy - 0.25) / 0.5) ** 2)) - 0.55 * smooth(0.12, 0.9, low); } // nape
  else z *= 1 - 0.1 * smooth(0.6, 1, low) - 0.05 * smooth(0.6, 1, dy);
  const m = smooth(0.12, 0.5, ct) * features;
  if (m > 0) {
    const s = f.s, X = Math.abs(x) / s, Y = (y - f.eyeY) / s, ex = f.eyeX / s;
    const t = clamp01((0.008 - Y) / 0.05), nh = Y > -0.042 ? mix(0.0015, f.nose, t ** 1.35) : f.nose * (1 - smooth(-0.042, -0.0515, Y)), nw = mix(0.0062, f.noseW, t * t), top = smooth(0.03, 0.004, Y);
    let o = nh * top * Math.exp(-((X / nw) ** 2)) + 0.007 * G(X, Y, f.noseW + 0.0015, -0.041, 0.0052, 0.006);
    o += f.brow * G(X, Y, ex * 0.8, 0.019, 0.022, 0.0085) - 0.0105 * G(X, Y, ex, 0.0, 0.0165, 0.0115) - 0.004 * G(X, Y, 0.011, 0.002, 0.006, 0.012);
    o += f.cheek * G(X, Y, 0.043, -0.026, 0.02, 0.018) - (f.age ? 0.003 : 0) * G(X, Y, 0.045, -0.055, 0.016, 0.018);
    o += 0.0045 * G(X, Y, 0, -0.068, 0.022, 0.02) - 0.0013 * G(X, Y, 0, -0.056, 0.0032, 0.007);
    const L = f.lipW, mouth = Math.exp(-((X / L) ** 4));
    o += f.lip * mouth * (Math.exp(-(((Y + 0.0635) / 0.0034) ** 2)) + 1.15 * Math.exp(-(((Y + 0.0725) / 0.0042) ** 2))) - 0.0026 * Math.exp(-((X / (L * 1.15)) ** 4)) * Math.exp(-(((Y + 0.0677) / 0.0016) ** 2)) - 0.0022 * G(X, Y, L + 0.001, -0.0675, 0.004, 0.005);
    o += -0.0032 * G(X, Y, 0, -0.083, 0.013, 0.005) + f.chin * G(X, Y, 0, -0.099, 0.016, 0.0115);
    z -= o * s * m; y -= 0.004 * s * m * G(X, Y, 0, -0.1, 0.02, 0.012) * f.chin * 100;
  }
  return out.set(x, y, z);
}
const TH = 1.5, tmp = V();
/** Paint-map position for a head direction: a disc around the face axis. Everything past the disc reads its plain rim. */
const faceUv = (th: number, ph: number): [number, number] => { const r = Math.min(1, th / TH) ** 0.86 * 0.248; return [0.25 + r * Math.cos(ph), 0.5 + r * 2 * Math.sin(ph)]; };

export class FacePainter {
  readonly canvas = document.createElement('canvas'); readonly g: CanvasRenderingContext2D;
  constructor(readonly f: Face, bg = '#fff') { this.canvas.width = 1024; this.canvas.height = 512; this.g = this.canvas.getContext('2d')!; const g = this.g; g.fillStyle = bg; g.fillRect(0, 0, 1024, 512); g.fillStyle = hex(f.skin); g.fillRect(0, 0, 512, 512); g.fillStyle = '#fff'; g.fillRect(1008, 496, 16, 16); }
  /** Canvas pixel for a face position (metres from the head centre). */
  at(x: number, y: number): [number, number] {
    const f = this.f; let th = 0.3, ph = 0, gx = x, gy = y;
    for (let i = 0; i < 7; i++) { const a = gx / f.w, b = gy / f.h; th = Math.asin(Math.min(0.999, Math.hypot(a, b))); ph = Math.atan2(b, a); headAt(f, th, ph, tmp); gx += (x - tmp.x) * 0.9; gy += (y - tmp.y) * 0.9; }
    const [u, v] = faceUv(th, ph); return [u * 1024, (1 - v) * 512];
  }
  fill(pts: [number, number][], c: string, blur = 0, alpha = 1) { const g = this.g; g.save(); g.globalAlpha = alpha; if (blur) g.filter = `blur(${blur}px)`; g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], i) => { const [a, b] = this.at(x, y); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.closePath(); g.fill(); g.restore(); }
  oval(x: number, y: number, rx: number, ry: number, c: string, blur = 0, alpha = 1, rot = 0) { const p: [number, number][] = []; for (let i = 0; i < 26; i++) { const t = i / 26 * Math.PI * 2, a = Math.cos(t) * rx, b = Math.sin(t) * ry; p.push([x + a * Math.cos(rot) - b * Math.sin(rot), y + a * Math.sin(rot) + b * Math.cos(rot)]); } this.fill(p, c, blur, alpha); }
  line(pts: [number, number][], w: number, c: string, blur = 0, alpha = 1) { const g = this.g; g.save(); g.globalAlpha = alpha; if (blur) g.filter = `blur(${blur}px)`; g.strokeStyle = c; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => { const [a, b] = this.at(x, y); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.stroke(); g.restore(); }
  face() {
    const f = this.f, s = f.s, Y = (y: number) => f.eyeY + y * s, dark = hex(mixHex(f.skin, 0x3a1410, 0.5)), deep = hex(mixHex(f.skin, 0x1a0808, 0.8)), warm = hex(mixHex(f.skin, 0xc83a2a, 0.45)), light = hex(mixHex(f.skin, 0xfff2de, 0.55)), lip = hex(f.lipC), age = f.age ?? 0;
    this.oval(0, Y(0.045), 0.045 * s, 0.022 * s, light, 14, 0.28); this.oval(0, Y(-0.015), 0.005 * s, 0.024 * s, light, 5, 0.4);
    for (const k of [-1, 1]) {
      this.oval(k * f.eyeX, Y(0.001), 0.021 * s, 0.013 * s, dark, 9, 0.16 + age * 0.45); this.oval(k * f.eyeX * 0.72, Y(0.004), 0.006 * s, 0.009 * s, dark, 5, 0.18 + 0.17 * age);
      this.oval(k * 0.044 * s, Y(-0.032), 0.017 * s, 0.013 * s, warm, 12, f.blush); this.oval(k * 0.034 * s, Y(-0.018), 0.012 * s, 0.004 * s, light, 6, 0.3);
      this.oval(k * 0.007 * s, Y(-0.0475), 0.0036 * s, 0.0021 * s, deep, 1.2, 0.95, k * 0.35); this.line([[k * f.noseW * s * 1.25, Y(-0.034)], [k * (f.noseW + 0.005) * s, Y(-0.041)], [k * (f.noseW + 0.003) * s, Y(-0.047)]], 2.5, dark, 2, 0.5);
      if (age) { this.line([[k * (f.noseW + 0.006) * s, Y(-0.044)], [k * 0.024 * s, Y(-0.056)], [k * 0.027 * s, Y(-0.069)]], 2.4, dark, 2, 0.5 * age); this.line([[k * (f.eyeX - 0.014 * s), Y(-0.013)], [k * f.eyeX, Y(-0.0175)], [k * (f.eyeX + 0.013 * s), Y(-0.014)]], 2, dark, 1.6, 0.6 * age); for (let i = 0; i < 3; i++) this.line([[k * (f.eyeX + 0.017 * s), Y(0.003 - i * 0.003)], [k * (f.eyeX + 0.026 * s), Y(0.007 - i * 0.006)]], 1.1, dark, 0.8, 0.45 * age); }
      if (f.freckles) for (let i = 0; i < 26; i++) { const a = noise3(i * 3.1, k * 7, 1), b = noise3(i * 5.7, k * 3, 4); this.oval(k * (0.012 + a * 0.05) * s, Y(-0.012 - b * 0.032), 0.0011 * s, 0.0011 * s, hex(mixHex(f.skin, 0x8a3c12, 0.75)), 0.5, 0.7); }
    }
    if (age) for (let i = 0; i < 2; i++) this.line([[-0.03 * s, Y(0.044 + i * 0.012)], [0, Y(0.046 + i * 0.012)], [0.03 * s, Y(0.044 + i * 0.012)]], 1.6, dark, 1.6, 0.3 * age);
    const L = f.lipW * s, up: [number, number][] = [[-L, Y(-0.0677)], [-L * 0.5, Y(-0.0622)], [-L * 0.17, Y(-0.0592)], [0, Y(-0.0606)], [L * 0.17, Y(-0.0592)], [L * 0.5, Y(-0.0622)], [L, Y(-0.0677)]];
    this.fill([...up, [L * 0.4, Y(-0.0685)], [-L * 0.4, Y(-0.0685)]], lip, 1.6, 0.55 + 0.3 * age); this.fill([[-L, Y(-0.0677)], [-L * 0.55, Y(-0.0755)], [0, Y(-0.0785)], [L * 0.55, Y(-0.0755)], [L, Y(-0.0677)]], hex(mixHex(f.lipC, f.skin, 0.25)), 1.8, 0.5 + 0.35 * age);
    if (age) this.line([[-L * 1.03, Y(-0.0672)], [-L * 0.5, Y(-0.0683)], [0, Y(-0.0676)], [L * 0.5, Y(-0.0683)], [L * 1.03, Y(-0.0672)]], 1.9, '#2a0c0c', 0.6, 0.9); else this.line([[-L * 1.16, Y(-0.0657)], [-L * 0.95, Y(-0.0668)], [-L * 0.5, Y(-0.0684)], [0, Y(-0.0683)], [L * 0.5, Y(-0.0684)], [L * 0.95, Y(-0.0668)], [L * 1.16, Y(-0.0657)]], 2.5, hex(mixHex(f.lipC, 0x160404, 0.82)), 0.7, 1); this.oval(0, Y(-0.0735), L * 0.35, 0.0016 * s, light, 1.6, 0.35); this.oval(0, Y(-0.0835), 0.011 * s, 0.003 * s, dark, 4, 0.35);
    // eye tile
    const g = this.g, cx = 640, cy = 128, R = 120, ir = hex(f.iris), sc = g.createRadialGradient(cx, cy, 10, cx, cy, R); sc.addColorStop(0, '#f1ece2'); sc.addColorStop(0.7, '#e6dcd0'); sc.addColorStop(1, '#c99a8c'); g.fillStyle = sc; g.fillRect(cx - 128, cy - 128, 256, 256);
    const I = 50; g.fillStyle = '#17110e'; g.beginPath(); g.arc(cx, cy, I + 3, 0, 7); g.fill(); const ig = g.createRadialGradient(cx, cy, 14, cx, cy, I); ig.addColorStop(0, hex(mixHex(f.iris, 0xd8a24a, 0.45))); ig.addColorStop(0.45, ir); ig.addColorStop(1, hex(mixHex(f.iris, 0, 0.65))); g.fillStyle = ig; g.beginPath(); g.arc(cx, cy, I, 0, 7); g.fill();
    g.globalAlpha = 0.35; for (let i = 0; i < 70; i++) { const a = i / 70 * 6.283; g.strokeStyle = i % 3 ? '#000' : '#fff'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(cx + Math.cos(a) * 21, cy + Math.sin(a) * 21); g.lineTo(cx + Math.cos(a) * (I - 5 - (i * 7 % 9)), cy + Math.sin(a) * (I - 5 - (i * 7 % 9))); g.stroke(); } g.globalAlpha = 1;
    g.fillStyle = '#050405'; g.beginPath(); g.arc(cx, cy, 22, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,.38)'; g.fillRect(cx - 128, cy - 128, 256, 62); // lid shadow
    return this;
  }
  texture() { const t = new THREE.CanvasTexture(this.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
}
export const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

export interface HeadOpt { bone: string; jaw?: string; seg: number; rows: number; from?: number; to?: number; paint?: (p: THREE.Vector3, th: number, ph: number) => number | null; back?: number }
/** The head surface from angle `from` to `to`; with `jaw` the lower face follows that bone. */
export function head(r: RigBuilder, f: Face, c: THREE.Vector3, o: HeadOpt) {
  r.on(SURF.skin, 0.05); const p = V(), a0 = o.from ?? 0, a1 = o.to ?? Math.PI;
  return r.grid(o.seg, o.rows, (u, v) => {
    const th = Math.max(0.002, mix(a0, a1, a0 > 0 ? v : v ** 1.45)), ph = u * Math.PI * 2; headAt(f, th, ph, p);
    const col = o.paint?.(p, th, ph) ?? 0xffffff; let b: BoneRef = o.bone;
    if (o.jaw) { const Y = (p.y - f.eyeY) / f.s, w = smooth(-0.0655, -0.07, Y) * smooth(0.02, -0.03, p.z) * smooth(0.85, 0.6, Math.abs(p.x) / f.w), q = 0.75 * G(Math.abs(p.x) / f.s, Y, f.lipW, -0.0677, 0.013, 0.013) * smooth(0, -0.03, p.z), s = p.x < 0 ? 'moL' : 'moR'; b = [[o.bone, Math.max(0, 1 - w - q)], [o.jaw, w * (1 - q)], [s, q]]; }
    return r.vert(c.x + p.x, c.y + p.y, c.z + p.z, col, b, Math.atan2(p.x, -p.z) * 0.085 / 0.05, p.y / 0.05, faceUv(th, ph));
  }, true);
}
/** Eyeballs, lids with lash lines, and brows. Bones: ey*, lu*, ll*, br* for L and R. */
export function eyes(r: RigBuilder, f: Face, c: THREE.Vector3, seg: number, o: { bone?: string; brow?: number; lash?: number; lid?: number } = {}) {
  const p = V(), R = f.eyeR, B = (n: string) => o.bone ?? n;
  for (const [s, k] of [['L', -1], ['R', 1]] as const) {
    const e = eyeAt(f, c, k);
    r.on(SURF.gloss, 0.05).grid(seg, Math.round(seg * 0.6), (u, v) => { const th = v * 1.9, ph = u * Math.PI * 2, d = Math.min(1, th / 1.35) * 0.115; return r.vert(e.x + Math.sin(th) * Math.cos(ph) * R, e.y + Math.sin(th) * Math.sin(ph) * R, e.z - Math.cos(th) * R * (1 + 0.05 * Math.exp(-((th / 0.4) ** 2))), 0xffffff, B('ey' + s), 0, 0, [0.625 + d * Math.cos(ph), 0.75 + d * 2 * Math.sin(ph)]); }, true);
    r.ball(e.x + 0.0042 * f.s, e.y + 0.0045 * f.s, e.z - R * 1.02, 0.0017 * f.s, 0.0019 * f.s, 0.0008, 0xffffff, o.bone ?? 'head', 6, 4); // catchlight
    // lids: shells hinged on the line through both corners, so the opening is almond shaped at any angle
    const skin = mixHex(f.skin, 0x5a2018, 0.16);
    for (const [n, up] of [['lu', 1], ['ll', -1]] as const) {
      r.on(SURF.skin, 0.04).grid(seg, 7, (u, v) => {
        const al = (u - 0.5) * Math.PI * 0.98, be = mix(0, 1.75, v), q = Math.cos(al), rr = R * (1.075 + 0.05 * Math.sin(Math.min(1, v * 1.4) * Math.PI) + (v === 0 ? 0.015 : 0));
        p.set(Math.sin(al) * rr * 1.08, up * Math.sin(be) * q * rr, -Math.cos(be) * q * rr); return r.vert(e.x + p.x, e.y + p.y, e.z + p.z, v < 0.05 ? mixHex(skin, 0x2a0d0a, 0.45) : v < 0.45 ? skin : f.skin, B(n + s), p.x / 0.04, v);
      }, up < 0);
      if (up > 0) { // lash line
        const lash: Knot[] = []; for (let i = 0; i <= 10; i++) { const al = (i / 10 - 0.5) * Math.PI * 0.94, rr = R * 1.13; lash.push({ p: V(e.x + Math.sin(al) * rr * 1.09, e.y + 0.0004, e.z - Math.cos(al) * rr), r: 0.0007 + 0.0006 * Math.cos(al), w: (0.0011 + 0.0009 * Math.cos(al)) * (o.lash ?? 1), c: 0x140c0c, b: B(n + s) }); }
        r.on(SURF.matte).tube(lash, 5, V(0, 1, 0));
      }
    }
    // brow: a tapered stroke of hair lying on the bone
    const n = 9, br: Knot[] = [], W = o.brow ?? 1; for (let i = 0; i <= n; i++) { const t = i / n, x = mix(0.0105, 0.041, t) * f.s, y = f.eyeY + (0.0165 + 0.0075 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62) - 0.0045 * t * t) * f.s; surfaceAt(f, k * x, y, p); br.push({ p: V(c.x + p.x, c.y + p.y, c.z + p.z - 0.0012), r: 0.0016 * f.s, w: 0.0036 * f.s * W * (t < 0.12 ? 0.6 : 1 - 0.75 * t * t), c: f.browC, b: B('br' + s) }); }
    r.on(SURF.hair, 0.012).tube(br, 6, V(0, 0, -1));
  }
}
export const eyeAt = (f: Face, c: THREE.Vector3, k: number) => { surfaceAt(f, k * f.eyeX, f.eyeY, tmp); return V(c.x + k * f.eyeX, c.y + f.eyeY, c.z + tmp.z + f.eyeR * 0.5); };
/** Front-surface point above a face position. */
export function surfaceAt(f: Face, x: number, y: number, out: THREE.Vector3) { let gx = x, gy = y; for (let i = 0; i < 6; i++) { const a = gx / f.w, b = gy / f.h; headAt(f, Math.asin(Math.min(0.999, Math.hypot(a, b))), Math.atan2(b, a), out); gx += (x - out.x) * 0.9; gy += (y - out.y) * 0.9; } return out; }
export function ears(r: RigBuilder, f: Face, c: THREE.Vector3, col: number, b: string, sc = 1) {
  const dark = mixHex(col, 0x5a1a10, 0.35);
  for (const k of [-1, 1]) {
    const at = headAt(f, 1.66, k > 0 ? -0.09 : Math.PI + 0.09, V(), 0), x = c.x + at.x - k * 0.005, y = c.y + f.eyeY - 0.014 * f.s, z = c.z + 0.008, S = f.s * sc, q = (u: number, v: number, o: number) => V(x + k * (o + 0.006 * S + v * 0.12), y + u * S, z + v * S + k * 0);
    r.on(SURF.skin, 0.05).ball(x + k * 0.003, y, z, 0.006 * S, 0.026 * S, 0.0155 * S, dark, b, 12, 8);
    const rim: Knot[] = [[-0.004, -0.011], [0.012, -0.013], [0.024, -0.004], [0.027, 0.007], [0.02, 0.017], [0.004, 0.018], [-0.012, 0.012], [-0.023, 0.003], [-0.026, -0.004]].map(([u, v], i) => ({ p: q(u, v, 0.002), r: (i > 6 ? 0.0052 : 0.0034) * S, c: col, b })); r.tube(rim, 7, V(1, 0, 0));
    r.tube([[-0.012, 0.004], [0.002, 0.009], [0.014, 0.004]].map(([u, v]) => ({ p: q(u, v, 0.0), r: 0.0032 * S, c: col, b })), 6, V(1, 0, 0));
  }
}
export interface HandOpt { x: number; y: number; z: number; k: number; s: number; skin: number; q: number; bones: (finger: number, joint: number) => BoneRef; palm: BoneRef; wrist: BoneRef; thumb?: BoneRef; nail?: number; long?: number }
/** A hand hanging down, palm toward the body, thumb forward. */
export function handMesh(r: RigBuilder, o: HandOpt) {
  const { x, y, z, k, s } = o, knuckle = mixHex(o.skin, 0x9a3a2a, 0.22), seg = Math.max(8, Math.round(14 * o.q)), fs = Math.max(6, Math.round(9 * o.q)), L = o.long ?? 1;
  const R = (dy: number, rx: number, rz: number, b: BoneRef, c = o.skin, dx = 0, dz = 0): Ring => ({ x: x + dx * k * s, y: y - dy * s, z: z + dz * s, rx: rx * s, rz: rz * s, b, c, sq: 2.4 });
  r.on(SURF.skin, 0.05).loft([R(-0.03, 0.017, 0.022, o.wrist), R(-0.008, 0.0155, 0.0215, o.palm), R(0.01, 0.0165, 0.027, o.palm), R(0.03, 0.0165, 0.035, o.palm), R(0.052, 0.0155, 0.0385, o.palm), R(0.07, 0.0145, 0.0385, o.palm, knuckle, 0.0015), R(0.08, 0.0105, 0.0365, o.palm)], seg, { disp: a => (Math.sin(a) * k > 0.4 ? 0.0009 * s * Math.cos(a * 8) : 0) });
  for (let f = 0; f < 4; f++) {
    const fz = z + (f - 1.5) * 0.0186 * s, len = [0.066, 0.076, 0.071, 0.055][f] * s * L, y0 = y - (0.072 - (f === 3 ? 0.004 : 0)) * s, w = [0.0089, 0.0092, 0.0088, 0.0076][f] * s, rings: Ring[] = [];
    const prof = [[0, 1.02], [0.12, 1], [0.3, 0.92], [0.42, 1.04], [0.5, 1.02], [0.62, 0.86], [0.73, 0.94], [0.84, 0.86], [0.95, 0.7], [1, 0.35]];
    for (const [t, m] of prof) rings.push({ x: x - k * 0.0065 * s * t * t, y: y0 - t * len, z: fz + (f - 1.5) * 0.002 * s * t, rx: w * m * 0.94, rz: w * m, c: Math.abs(t - 0.46) < 0.05 || Math.abs(t - 0.73) < 0.02 ? knuckle : t > 0.9 ? mixHex(o.skin, 0xc05a4a, 0.25) : o.skin, b: t < 0.4 ? o.bones(f, 0) : t < 0.5 ? half(o.bones(f, 0), o.bones(f, 1)) : o.bones(f, 1) });
    r.on(SURF.skin, 0.05).loft(rings, fs);
    r.on(SURF.gloss).ball(x + k * (w * 0.62 - 0.006 * s), y0 - len * 0.88, fz + (f - 1.5) * 0.0018 * s, 0.0022 * s, 0.0068 * s, w * 0.62, o.nail ?? mixHex(o.skin, 0xffe0d4, 0.5), o.bones(f, 1), 7, 4);
  }
  const T = (dy: number, dz: number, q: number, dx = 0): Knot => ({ p: V(x - k * (0.004 + dx) * s, y - dy * s, z - dz * s), r: q * s * 0.92, w: q * s, c: o.skin, b: dy > 0.03 ? o.thumb ?? o.palm : o.palm });
  r.on(SURF.skin, 0.05).tube([T(0.008, 0.014, 0.012), T(0.022, 0.027, 0.0138), T(0.038, 0.039, 0.0112), T(0.05, 0.0465, 0.0092), T(0.057, 0.05, 0.0098), T(0.07, 0.056, 0.0086), T(0.08, 0.06, 0.0058)], fs, V(1, 0, 0));
}
const half = (a: BoneRef, b: BoneRef): BoneRef => typeof a === 'string' && typeof b === 'string' ? (a === b ? a : [a, b, 0.5]) : a;

/** Closes the ends of a shoe in a curve instead of a flat cut. */
export const endRound = (v: number) => Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - v / 0.05, 1 - (1 - v) / 0.035) ** 2));
/** Shoe cross-sections from heel (v = 0) to toe (v = 1). Rows: [v, half width, bottom, top]. `x` = foot centre, sole on y = 0. */
export function shoe(r: RigBuilder, x: number, k: number, z0: number, len: number, rows: number[][], seg: number, n: number, surf: number, col: number, b: BoneRef, paint?: (v: number, a: number) => number | null, grow = 0) {
  const at = (v: number, i: number) => { let j = 0; while (j < rows.length - 2 && v > rows[j + 1][0]) j++; const a = rows[j], c = rows[j + 1], t = clamp01((v - a[0]) / (c[0] - a[0])), e = t * t * (3 - 2 * t); return mix(a[i], c[i], (t + e) / 2); };
  r.on(surf, 0.09).grid(seg, n, (u, w) => {
    const v = 0.5 - 0.5 * Math.cos(w * Math.PI), a = u * Math.PI * 2, round = endRound(v), lo0 = at(v, 2), hi0 = at(v, 3) + grow, W = (at(v, 1) + grow) * round, md = mix(lo0, hi0, 0.4), lo = mix(md, lo0, round), hi = mix(md, hi0, round), s = Math.sin(a), q = Math.cos(a), e = q < 0 ? 0.45 : 0.86, m = mix(lo, hi, 0.3), y = q > 0 ? m + (hi - m) * q ** e : m - (m - lo) * (-q) ** e, z = z0 - v * len;
    return r.vert(x + Math.sign(s) * Math.abs(s) ** (q < 0 ? 0.6 : 0.95) * W - k * 0.012 * smooth(0.4, 1, v), y, z, paint?.(v, a) ?? col, b, u * 2, v * 3);
  });
  return at;
}

/** One lock of hair: a flattened, tapering tube through the given points. */
export function lock(r: RigBuilder, pts: THREE.Vector3[], w: number, th: number, c: number, b: BoneRef | ((i: number) => BoneRef), up: THREE.Vector3, o: { seg?: number; tip?: number; root?: number; tile?: number } = {}) {
  const n = pts.length - 1; r.on(SURF.hair, o.tile ?? 0.03).tube(pts.map((p, i) => { const t = i / n, k = mix(o.root ?? 0.7, 1, Math.min(1, t * 3)) * (1 - (1 - (o.tip ?? 0.08)) * smooth(0.45, 1, t)); return { p, r: th * k, w: w * k, c, b: typeof b === 'function' ? b(i) : b }; }), o.seg ?? 6, up, { ridge: 0.12 });
}
/** Smooth curve through control points. */
export const curve = (pts: THREE.Vector3[], n: number) => new THREE.CatmullRomCurve3(pts, false, 'centripetal').getPoints(n);

export const FACES: Record<'vale' | 'kit' | 'june' | 'sam', Face> = {
  vale: { w: 0.071, h: 0.113, d: 0.094, jaw: 0.2, flat: 0.72, s: 1, eyeX: 0.031, eyeY: 0.006, eyeR: 0.0132, nose: 0.022, noseW: 0.0092, brow: 0.0048, cheek: 0.0062, lip: 0.0026, lipW: 0.0235, chin: 0.006, skin: 0xc9ac98, lipC: 0x7d3a3a, browC: 0x3a231c, iris: 0x5f7486, blush: 0.1, age: 0.9 },
  kit: { w: 0.0775, h: 0.108, d: 0.099, jaw: 0.17, flat: 0.72, s: 0.93, eyeX: 0.0325, eyeY: -0.009, eyeR: 0.0172, nose: 0.0135, noseW: 0.0084, brow: 0.0024, cheek: 0.0062, lip: 0.0024, lipW: 0.0205, chin: 0.0045, skin: 0xe0b094, lipC: 0xb9776a, browC: 0x6a3318, iris: 0x4f7a5a, blush: 0.32, freckles: true },
  june: { w: 0.0765, h: 0.107, d: 0.099, jaw: 0.2, flat: 0.72, s: 0.93, eyeX: 0.0325, eyeY: -0.009, eyeR: 0.0176, nose: 0.0125, noseW: 0.0104, brow: 0.0018, cheek: 0.0066, lip: 0.0038, lipW: 0.0215, chin: 0.0042, skin: 0x74503d, lipC: 0x6e3a36, browC: 0x17100e, iris: 0x4a2a16, blush: 0.12 },
  sam: { w: 0.077, h: 0.108, d: 0.099, jaw: 0.2, flat: 0.72, s: 0.93, eyeX: 0.0325, eyeY: -0.009, eyeR: 0.0174, nose: 0.013, noseW: 0.009, brow: 0.0022, cheek: 0.006, lip: 0.0032, lipW: 0.021, chin: 0.0043, skin: 0xc48f6c, lipC: 0x9c5548, browC: 0x241812, iris: 0x3d2817, blush: 0.2 }
};
