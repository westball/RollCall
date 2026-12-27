/** Tiling material sets painted at load: albedo, a normal map from a height field, and a mask map
 *  (R = how much vertex colour tints the albedo, G = roughness, B = large old stains, sampled at a wider scale). Nothing is downloaded. */
import * as THREE from 'three';

type C2 = CanvasRenderingContext2D;
export type Quality = 'low' | 'standard' | 'high';
export interface Surface { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; metres: number }
export type SurfaceName = 'wall' | 'vct' | 'carpet' | 'floorwood' | 'ceil' | 'paint' | 'metal' | 'wood';

let seed = 7;
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rr = (a: number, b: number) => a + (b - a) * R();
const pick = <T>(a: readonly T[]) => a[Math.floor(R() * a.length)];
const gray = (v: number) => { const k = Math.max(0, Math.min(255, Math.round(v * 255))); return `rgb(${k},${k},${k})`; };
const canvas = (w: number, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** Tileable value noise, a few octaves, roughly -1..1. */
export function fbm(N: number, f0: number, oct: number, sd: number, fy = f0): Float32Array {
  const keep = seed; seed = sd; const out = new Float32Array(N * N); let amp = 1, tot = 0, fx = f0, gy = fy;
  for (let o = 0; o < oct; o++, amp *= 0.5, fx *= 2, gy *= 2) {
    const L = new Float32Array(fx * gy); for (let i = 0; i < L.length; i++) L[i] = R() * 2 - 1; tot += amp;
    const x0 = new Int32Array(N), x1 = new Int32Array(N), wx = new Float32Array(N);
    for (let x = 0; x < N; x++) { const p = x / N * fx, i = Math.floor(p), t = p - i; x0[x] = i % fx; x1[x] = (i + 1) % fx; wx[x] = t * t * (3 - 2 * t); }
    for (let y = 0, k = 0; y < N; y++) {
      const p = y / N * gy, i = Math.floor(p), t = p - i, w = t * t * (3 - 2 * t), a = (i % gy) * fx, b = ((i + 1) % gy) * fx;
      for (let x = 0; x < N; x++, k++) { const u = L[a + x0[x]], v = L[b + x0[x]], q = u + (L[a + x1[x]] - u) * wx[x]; out[k] += amp * (q + (v + (L[b + x1[x]] - v) * wx[x] - q) * w); }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot * 0.62; seed = keep; return out;
}
/** Noise as a transparent brush: colour where the field is above lo, solid by hi. */
function cloud(f: Float32Array, N: number, rgb: [number, number, number], lo: number, hi: number) {
  const c = canvas(N), g = c.getContext('2d')!, d = g.createImageData(N, N), k = 255 / (hi - lo);
  for (let i = 0, j = 0; i < f.length; i++, j += 4) { d.data[j] = rgb[0]; d.data[j + 1] = rgb[1]; d.data[j + 2] = rgb[2]; d.data[j + 3] = Math.max(0, Math.min(255, (f[i] - lo) * k)); }
  g.putImageData(d, 0, 0); return c;
}

/** Shared noise fields for one build. */
class Noise {
  low: Float32Array; mid: Float32Array; fine: Float32Array; N = 256;
  constructor(readonly F: number) { this.low = fbm(256, 4, 5, 11); this.mid = fbm(256, 14, 4, 23); this.fine = fbm(F, F / 8, 3, 37); }
}
interface Ink { a?: string; h?: number; r?: number; m?: number; al?: number }

/** Four layers painted together in shared units. */
class Paint {
  a: C2; h: C2; r: C2; m: C2; private all: C2[];
  constructor(readonly S: number, readonly U: number, readonly metres: number, base: Required<Omit<Ink, 'al'>>) {
    this.all = [S, S, S, S].map(n => { const g = canvas(n).getContext('2d', { willReadFrequently: true })!; g.scale(S / U, S / U); g.lineCap = g.lineJoin = 'round'; return g; });
    [this.a, this.h, this.r, this.m] = this.all; this.fill(base, g => g.fillRect(0, 0, U, U));
  }
  /** Draw one shape into every layer that has ink for it. */
  fill(k: Ink, f: (g: C2) => void) {
    const cols = [k.a, k.h === undefined ? undefined : gray(k.h), k.r === undefined ? undefined : gray(k.r), k.m === undefined ? undefined : gray(k.m)];
    this.all.forEach((g, i) => { const c = cols[i]; if (c === undefined) return; g.globalAlpha = k.al ?? 1; g.fillStyle = g.strokeStyle = c; f(g); g.globalAlpha = 1; });
  }
  /** Same, repeated across the seams for a shape of radius q around x,y. */
  wrap(x: number, y: number, q: number, k: Ink, f: (g: C2) => void) {
    const U = this.U; for (const ox of [-U, 0, U]) for (const oy of [-U, 0, U]) { if (x + ox + q < 0 || x + ox - q > U || y + oy + q < 0 || y + oy - q > U) continue; this.fill(k, g => { g.save(); g.translate(x + ox, y + oy); f(g); g.restore(); }); }
  }
  /** A ragged flake. */
  chip(x: number, y: number, q: number, k: Ink) { const n = 7 + Math.floor(R() * 5), p = Array.from({ length: n }, (_, i) => { const a = i / n * 6.283, s = q * rr(0.45, 1.1); return [Math.cos(a) * s, Math.sin(a) * s * 0.8]; }); this.wrap(x, y, q * 1.2, k, g => { g.beginPath(); for (const [u, v] of p) g.lineTo(u, v); g.fill(); }); }
  scratch(x: number, y: number, len: number, ang: number, w: number, k: Ink) { const b = rr(-0.12, 0.12) * len, c = Math.cos(ang), s = Math.sin(ang); this.wrap(x, y, len, k, g => { g.lineWidth = w; g.beginPath(); g.moveTo(-c * len / 2, -s * len / 2); g.quadraticCurveTo(-s * b, c * b, c * len / 2, s * len / 2); g.stroke(); }); }
  over(layer: 'a' | 'h' | 'r' | 'm', img: HTMLCanvasElement, al: number, rep = 1) { const g = this[layer], d = this.U / rep, ox = -R() * d, oy = -R() * d; g.globalAlpha = al; for (let y = 0; y <= rep; y++) for (let x = 0; x <= rep; x++) g.drawImage(img, ox + x * d, oy + y * d, d, d); g.globalAlpha = 1; }
  blurHeight(px: number) { const g = this.h, c = canvas(this.S), q = c.getContext('2d')!; q.filter = `blur(${px}px)`; q.drawImage(g.canvas, 0, 0); g.save(); g.resetTransform(); g.drawImage(c, 0, 0); g.restore(); }
  /** Large stains, white on black, in the same units. */
  stain(f: (g: C2) => void) { const g = canvas(this.S / 2).getContext('2d')!; g.scale(this.S / 2 / this.U, this.S / 2 / this.U); g.fillStyle = '#000'; g.fillRect(0, 0, this.U, this.U); f(g); this.b = g.canvas; }
  private b: HTMLCanvasElement | null = null;
  /** depth: metres from black to white in the height layer. */
  done(o: { depth: number; fine: Float32Array; F: number; fineAmp: number; roughAmp: number; soft?: number; tiles?: [number, number] }): Surface {
    if (o.soft) this.blurHeight(o.soft);
    const S = this.S, H = this.h.getImageData(0, 0, S, S).data, h = new Float32Array(S * S), k = o.depth / 255, F = o.F;
    for (let y = 0, i = 0; y < S; y++) { const fy = (y % F) * F; for (let x = 0; x < S; x++, i++) h[i] = H[i * 4] * k + o.fine[fy + x % F] * o.fineAmp; }
    if (o.tiles) { // no two tiles are laid quite level
      const [n, amp] = o.tiles, c = S / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = rr(-amp, amp) / c, b = rr(-amp, amp) / c; for (let y = 0; y < c; y++) for (let x = 0, q = (j * c + y) * S + i * c; x < c; x++, q++) h[q] += a * x + b * y; }
    }
    return pack(this.a.canvas, h, this.r.getImageData(0, 0, S, S).data, this.m.getImageData(0, 0, S, S).data, S, this.metres, o.fine, F, o.roughAmp, this.b);
  }
}
function tune(t: THREE.Texture, srgb: boolean) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }
/** Height (metres, canvas order) to a normal map; roughness and tint mask to a second map. */
function pack(albedo: HTMLCanvasElement, h: Float32Array, r: Uint8ClampedArray | Float32Array, m: Uint8ClampedArray | null, S: number, metres: number, fine: Float32Array, F: number, ra: number, b: HTMLCanvasElement | null = null): Surface {
  let B: Uint8ClampedArray | null = null; if (b) { const g = canvas(S).getContext('2d')!; g.drawImage(b, 0, 0, S, S); B = g.getImageData(0, 0, S, S).data; }
  const N = new Uint8Array(S * S * 4), M = new Uint8Array(S * S * 4), inv = S / metres / 2, rs = r instanceof Float32Array ? 255 : 1, st = r instanceof Float32Array ? 1 : 4;
  for (let y = 0, i = 0; y < S; y++) {
    const up = (y ? y - 1 : S - 1) * S, dn = (y < S - 1 ? y + 1 : 0) * S, row = y * S, out = (S - 1 - y) * S, fy = (y % F) * F;
    for (let x = 0; x < S; x++, i++) {
      const dx = (h[row + (x ? x - 1 : S - 1)] - h[row + (x < S - 1 ? x + 1 : 0)]) * inv, dy = (h[dn + x] - h[up + x]) * inv, l = 127 / Math.sqrt(dx * dx + dy * dy + 1), o = (out + x) * 4;
      N[o] = 128 + dx * l; N[o + 1] = 128 + dy * l; N[o + 2] = 128 + l; N[o + 3] = 255;
      const q = r[i * st] * rs + fine[fy + x % F] * ra * 255; M[o] = m ? m[i * 4] : 255; M[o + 1] = q < 8 ? 8 : q > 255 ? 255 : q; M[o + 2] = B ? B[i * 4] : 0; M[o + 3] = 255;
    }
  }
  const dt = (d: Uint8Array) => tune(new THREE.DataTexture(d, S, S, THREE.RGBAFormat), false);
  return { map: tune(new THREE.CanvasTexture(albedo), true), normalMap: dt(N), roughnessMap: dt(M), metres };
}

const BASE = 1024; // painters work in 1024 units
/** 3.2 m of painted block, aligned to the floor: v is height, so wear sits where trolleys and shoes reach. */
function wall(S: number, n: Noise): Surface {
  seed = 7; const u = 320, Y = (m: number) => BASE - m * u;
  const p = new Paint(S, BASE, 3.2, { a: '#dedad0', h: 0.72, r: 0.62, m: 1 });
  p.fill({ r: 0.44 }, g => g.fillRect(0, Y(1.15), BASE, 1.15 * u)); // gloss paint below the rail
  for (let r = 0; r < 16; r++) for (let c = -1; c < 8; c++) { const x = c * 128 + (r % 2) * 64, y = r * 64; p.fill({ a: pick(['#000', '#fff', '#8a7a5c', '#fff']), al: rr(0.01, 0.07) }, g => g.fillRect(x, y, 128, 64)); p.fill({ h: rr(0.62, 0.82), al: 0.8 }, g => g.fillRect(x + 2, y + 2, 124, 60)); }
  // pores of the block, half filled with paint
  for (let i = 0; i < 5200; i++) { const x = R() * BASE, y = R() * BASE, q = rr(0.6, 2); p.fill({ h: 0.42, a: '#8d877a', al: rr(0.25, 0.8) }, g => g.fillRect(x, y, q, q * rr(0.6, 1.2))); }
  // joints
  for (let r = 0; r < 16; r++) { p.fill({ a: '#b9b3a5', h: 0.14, r: 0.8, al: 0.8 }, g => g.fillRect(0, r * 64 - 2, BASE, 4)); p.fill({ a: '#fff', al: 0.12 }, g => g.fillRect(0, r * 64 + 2, BASE, 1.4)); for (let c = 0; c < 8; c++) { const x = c * 128 + (r % 2) * 64; p.fill({ a: '#b9b3a5', h: 0.14, r: 0.8, al: 0.8 }, g => g.fillRect(x - 2, r * 64, 4, 64)); } }
  p.over('a', cloud(n.low, 256, [92, 78, 52], 0.1, 1.6), 0.24, 1); p.over('a', cloud(n.mid, 256, [255, 252, 240], 0.2, 1.4), 0.2, 2); p.over('r', cloud(n.low, 256, [230, 230, 230], 0, 1.2), 0.35, 1);
  // years of hands, shoes and carts
  const gr = p.a.createLinearGradient(0, Y(0.34), 0, BASE); gr.addColorStop(0, 'rgba(42,33,20,0)'); gr.addColorStop(1, 'rgba(38,29,17,.62)'); p.a.fillStyle = gr; p.a.fillRect(0, Y(0.34), BASE, 0.34 * u);
  for (let i = 0; i < 46; i++) p.scratch(R() * BASE, Y(rr(0.62, 0.9)), rr(20, 190), rr(-0.05, 0.05), rr(0.8, 3.4), { a: pick(['#2a241c', '#4a4238', '#1d1a17']), r: 0.6, al: rr(0.12, 0.5) });
  for (let i = 0; i < 34; i++) p.scratch(R() * BASE, Y(rr(0.12, 0.3)), rr(10, 60), rr(-0.6, 0.6), rr(1.5, 6), { a: '#17130f', r: 0.55, al: rr(0.12, 0.42) });
  for (let i = 0; i < 17; i++) { const x = R() * BASE, y = Y(rr(0.12, 0.95)), q = R() < 0.2 ? rr(5, 10) : rr(1.5, 4.5); p.chip(x, y, q * 1.25, { a: '#cfc8b8', h: 0.6, m: 0.7, al: 0.6 }); for (let k = 0; k < 3; k++) p.chip(x + rr(-q, q), y + rr(-q, q) * 0.7, q * rr(0.5, 0.9), { a: pick(['#77726a', '#67625a', '#857f74']), h: 0.28, r: 0.95, m: 0 }); }
  for (let i = 0; i < 9; i++) { const x = R() * BASE, y = Y(rr(1.3, 3.1)); p.chip(x, y, rr(2, 6), { a: '#9b9486', h: 0.3, r: 0.95, m: 0.1 }); }
  // drips: rust and old leaks from above, paint runs under the rail
  p.stain(g => { for (let i = 0; i < 11; i++) { const x = R() * BASE, w = rr(8, 46), l = rr(200, 620), top = R() < 0.7 ? 0 : rr(100, 300); for (let k = 0; k < 16; k++) { const u = x + rr(-w, w), e = l * rr(0.35, 1), t = rr(1.5, 9), q = g.createLinearGradient(0, top, 0, top + e); q.addColorStop(0, `rgba(255,255,255,${rr(0.08, 0.3)})`); q.addColorStop(0.7, `rgba(255,255,255,${rr(0.03, 0.12)})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; for (const o of [-BASE, 0, BASE]) g.fillRect(u + o, top, t, e); } } g.globalAlpha = 0.35; g.drawImage(cloud(n.low, 256, [255, 255, 255], 0.2, 1.4), 0, 0, BASE, BASE); });
  for (let i = 0; i < 24; i++) { const x = R() * BASE, l = rr(6, 40); p.fill({ h: 0.95, a: '#fff', al: 0.3 }, g => { g.lineWidth = rr(1.6, 3); g.beginPath(); g.moveTo(x, Y(1.12)); g.lineTo(x, Y(1.12) + l); g.stroke(); g.beginPath(); g.arc(x, Y(1.12) + l, 2.2, 0, 7); g.fill(); }); }
  // one hairline crack stepping down the joints
  p.fill({ a: '#2c261e', h: 0.02, r: 0.95, al: 0.8 }, g => { g.lineWidth = 1.4; g.beginPath(); let x = 700, y = 60; g.moveTo(x, y); for (let i = 0; i < 9; i++) { x += i % 2 ? rr(20, 60) : rr(-4, 4); y += i % 2 ? rr(-3, 3) : 64; g.lineTo(x, y); } g.stroke(); });
  return p.done({ depth: 0.007, fine: n.fine, F: n.F, fineAmp: 0.00022, roughAmp: 0.06, soft: S / 1024 });
}
/** 4.8 m: sixteen by sixteen waxed vinyl tiles. */
function vct(S: number, n: Noise): Surface {
  seed = 19; const t = BASE / 16, p = new Paint(S, BASE, 4.8, { a: '#cfc9ba', h: 0.7, r: 0.3, m: 1 });
  for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
    const x = i * t, y = j * t, dark = (i + j) % 2, odd = R() < 0.035, L = (dark ? 0.72 : 0.84) + rr(-0.03, 0.03);
    p.fill({ a: `rgb(${255 * L * (odd ? 0.98 : 1)},${250 * L * (odd ? 0.9 : 1)},${238 * L * (odd ? 0.8 : 0.97)})`, r: rr(0.24, 0.38), h: rr(0.62, 0.78) }, g => g.fillRect(x, y, t, t));
    // marbling runs the way each tile was laid
    p.a.save(); p.a.beginPath(); p.a.rect(x, y, t, t); p.a.clip(); for (let q = 0; q < 20; q++) { p.a.globalAlpha = rr(0.08, 0.32); p.a.fillStyle = pick(['#fff', '#8b8576', '#6b665b', '#a4997e', '#fff']); const a = rr(1.5, 9), b = rr(0.6, 1.8); if (dark) p.a.fillRect(x + R() * t, y + R() * t, a, b); else p.a.fillRect(x + R() * t, y + R() * t, b, a); } p.a.restore();
    if (R() < 0.03) p.chip(x + pick([1, t - 1]), y + pick([1, t - 1]), rr(4, 9), { a: '#4a4335', h: 0.2, r: 0.9 });
    if (R() < 0.016) p.fill({ a: '#3a342a', h: 0.1, r: 0.8, al: 0.8 }, g => { g.lineWidth = 0.7; g.beginPath(); g.moveTo(x, y + rr(5, t)); g.lineTo(x + rr(20, 40), y + rr(10, 50)); g.lineTo(x + t, y + rr(5, t)); g.stroke(); });
  }
  for (let i = 0; i < 16; i++) p.fill({ a: '#4b453a', h: 0.1, r: 0.85, al: 0.7 }, g => { g.fillRect(i * t - 0.45, 0, 0.9, BASE); g.fillRect(0, i * t - 0.45, BASE, 0.9); });
  // worn wax: dull where feet go, still shiny in between
  p.over('r', cloud(n.low, 256, [196, 196, 196], -0.1, 0.8), 0.85, 1); p.over('r', cloud(n.mid, 256, [34, 34, 34], 0.35, 1.2), 0.5, 1);
  p.over('a', cloud(n.low, 256, [64, 52, 34], 0, 1.6), 0.2, 1); p.over('a', cloud(n.mid, 256, [50, 42, 30], 0.3, 1.8), 0.22, 1);
  for (let i = 0; i < 70; i++) p.scratch(R() * BASE, R() * BASE, rr(8, 46), rr(0, 3.14), rr(0.5, 2.1), { a: '#1a1612', r: 0.5, al: rr(0.12, 0.55) });
  for (let i = 0; i < 90; i++) p.scratch(R() * BASE, R() * BASE, rr(10, 70), rr(0, 3.14), 0.4, { a: '#fff', r: 0.6, h: 0.55, al: rr(0.1, 0.35) });
  p.stain(g => { g.globalAlpha = 0.7; g.drawImage(cloud(n.low, 256, [255, 255, 255], 0, 1.2), 0, 0, BASE, BASE); g.globalAlpha = 0.5; g.drawImage(cloud(n.mid, 256, [255, 255, 255], 0.5, 1.4), 0, 0, BASE, BASE); });
  return p.done({ depth: 0.006, fine: n.fine, F: n.F, fineAmp: 0.00009, roughAmp: 0.05, soft: S / 2048, tiles: [16, 0.0011] });
}
/** 4 m of maple strip under too much varnish. */
function floorwood(S: number, n: Noise): Surface {
  seed = 31; const p = new Paint(S, BASE, 4, { a: '#c9a06a', h: 0.7, r: 0.24, m: 1 }), k = 72, w = BASE / k;
  for (let i = 0; i < k; i++) for (let x = -R() * 260, y = i * w; x < BASE;) { const l = rr(90, 330), L = rr(60, 74); const a = `hsl(${rr(28, 35)} ${rr(32, 44)}% ${L}%)`; p.fill({ a, h: rr(0.6, 0.78), r: rr(0.2, 0.3) }, g => g.fillRect(x, y, l, w)); for (let q = 0; q < 7; q++) { p.a.globalAlpha = rr(0.05, 0.2); p.a.fillStyle = pick(['#6b4520', '#8a5d30', '#f6dcae']); p.a.fillRect(x + R() * l, y + R() * w, Math.min(rr(20, 160), l), rr(0.4, 1.2)); } p.a.globalAlpha = 1; p.fill({ a: '#4a2f16', h: 0.15, r: 0.7, al: 0.7 }, g => g.fillRect(x, y, 0.8, w)); x += l; }
  for (let i = 0; i < k; i++) p.fill({ a: '#4a2f16', h: 0.2, r: 0.7, al: 0.55 }, g => g.fillRect(0, i * w - 0.35, BASE, 0.7));
  p.over('r', cloud(n.low, 256, [165, 165, 165], 0, 1), 0.75, 1); p.over('a', cloud(n.low, 256, [74, 44, 18], 0, 1.7), 0.22, 1);
  for (let i = 0; i < 80; i++) p.scratch(R() * BASE, R() * BASE, rr(8, 60), rr(0, 3.14), rr(0.8, 3), { a: '#15100c', r: 0.45, al: rr(0.1, 0.45) });
  for (let i = 0; i < 110; i++) p.scratch(R() * BASE, R() * BASE, rr(10, 80), rr(0, 3.14), 0.4, { a: '#fff2d8', r: 0.55, al: rr(0.08, 0.3) });
  p.stain(g => { g.globalAlpha = 0.7; g.drawImage(cloud(n.low, 256, [255, 255, 255], 0, 1.2), 0, 0, BASE, BASE); g.globalAlpha = 0.5; g.drawImage(cloud(n.mid, 256, [255, 255, 255], 0.5, 1.4), 0, 0, BASE, BASE); });
  return p.done({ depth: 0.0045, fine: n.fine, F: n.F, fineAmp: 0.00003, roughAmp: 0.03 });
}
/** 2.4 m: sixteen lay-in tiles on a painted grid. */
function ceil(S: number, n: Noise): Surface {
  seed = 43; const p = new Paint(S, BASE, 2.4, { a: '#d8d5cb', h: 0.55, r: 0.95, m: 1 }), t = 256;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = i * t, y = j * t; p.fill({ a: pick(['#000', '#fff', '#8a7c50']), al: rr(0, 0.07) }, g => g.fillRect(x, y, t, t)); const sag = R() < 0.3 ? 0.35 : 0.08, q = p.h.createRadialGradient(x + 128, y + 128, 10, x + 128, y + 128, 150); q.addColorStop(0, `rgba(255,255,255,${sag})`); q.addColorStop(1, 'rgba(255,255,255,0)'); p.h.fillStyle = q; p.h.fillRect(x, y, t, t); }
  for (let i = 0; i < 9000; i++) { const x = R() * BASE, y = R() * BASE, w = rr(0.8, 5), h = rr(0.8, 2.2); p.fill({ a: '#6d6a60', h: 0.12, al: rr(0.35, 0.9) }, g => g.fillRect(x, y, R() < 0.7 ? w : h, R() < 0.7 ? h : w)); }
  p.stain(g => { for (const [x, y, q] of [[250, 210, 120], [740, 640, 165], [180, 800, 70], [860, 160, 60], [520, 930, 45]]) { const f = [rr(0, 6), rr(0, 6), rr(0, 6), rr(0, 6)]; for (const ox of [-BASE, 0, BASE]) for (const oy of [-BASE, 0, BASE]) { if (x + ox + q * 1.4 < 0 || x + ox - q * 1.4 > BASE || y + oy + q * 1.4 < 0 || y + oy - q * 1.4 > BASE) continue;
    for (const [k, al, line] of [[1, 0.3, 5], [0.9, 0.1, 0], [0.74, 0.2, 3], [0.5, 0.14, 2.5]]) { g.beginPath(); for (let i = 0; i < 64; i++) { const an = i / 64 * 6.283, d = q * k * (1 + 0.15 * Math.sin(an * 2 + f[0]) + 0.1 * Math.sin(an * 3 + f[1] + k) + 0.05 * Math.sin(an * 5 + f[2]) + 0.03 * Math.sin(an * 11 + f[3])); g.lineTo(x + ox + Math.cos(an) * d, y + oy + Math.sin(an) * d); } g.closePath(); g.globalAlpha = al; g.fillStyle = g.strokeStyle = '#fff'; g.fill(); if (line) { g.lineWidth = line; g.stroke(); } } } } });
  for (let i = 0; i < 4; i++) p.fill({ a: '#e9e6dc', h: 0.95, r: 0.5 }, g => { g.fillRect(i * t - 5, 0, 10, BASE); g.fillRect(0, i * t - 5, BASE, 10); });
  for (let i = 0; i < 4; i++) p.fill({ a: '#4a463c', h: 0.2, al: 0.6 }, g => { for (const o of [-6.5, 5]) { g.fillRect(i * t + o, 0, 1.5, BASE); g.fillRect(0, i * t + o, BASE, 1.5); } });
  p.over('a', cloud(n.low, 256, [80, 66, 40], 0.1, 1.8), 0.2, 1);
  return p.done({ depth: 0.008, fine: n.fine, F: n.F, fineAmp: 0.0002, roughAmp: 0.03, tiles: [4, 0.004] });
}
/** 1 m of brushed-on paint, plastic, plaster: everything small. */
function paint(S: number, n: Noise): Surface {
  seed = 53; const p = new Paint(S, BASE, 1, { a: '#e6e3dc', h: 0.6, r: 0.55, m: 1 });
  p.over('a', cloud(n.low, 256, [70, 58, 38], 0, 1.7), 0.16, 1); p.over('r', cloud(n.low, 256, [215, 215, 215], 0, 1.2), 0.5, 1); p.over('a', cloud(n.mid, 256, [40, 34, 26], 0.5, 1.8), 0.16, 1);
  for (let i = 0; i < 50; i++) p.scratch(R() * BASE, R() * BASE, rr(10, 80), rr(0, 3.14), rr(0.6, 1.4), { a: pick(['#57504a', '#6a635a', '#f4f0e6']), h: 0.45, r: 0.75, al: rr(0.1, 0.35) });
  for (let i = 0; i < 7; i++) p.chip(R() * BASE, R() * BASE, rr(2, 6), { a: '#6e675c', h: 0.3, r: 0.9, m: 0.6 });
  return p.done({ depth: 0.0014, fine: n.fine, F: n.F, fineAmp: 0.00005, roughAmp: 0.08 });
}
/** 1 m of enamelled sheet steel: dents, key scratches, a little rust. */
function metal(S: number, n: Noise): Surface {
  seed = 61; const p = new Paint(S, BASE, 1, { a: '#e4e2de', h: 0.6, r: 0.34, m: 1 });
  for (let i = 0; i < 16; i++) { const x = R() * BASE, y = R() * BASE, q = rr(30, 120); p.wrap(x, y, q, { h: 0 }, g => { const w = g.createRadialGradient(0, 0, 0, 0, 0, q); w.addColorStop(0, 'rgba(0,0,0,.35)'); w.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = w; g.fillRect(-q, -q, q * 2, q * 2); }); }
  p.over('a', cloud(n.low, 256, [62, 52, 38], 0.1, 1.8), 0.18, 1); p.over('r', cloud(n.mid, 256, [170, 170, 170], 0, 1.2), 0.45, 1);
  for (let i = 0; i < 70; i++) p.scratch(R() * BASE, R() * BASE, rr(8, 60), rr(0, 3.14), rr(0.4, 1), { a: '#a9aaa8', h: 0.48, r: 0.46, m: 0.55, al: rr(0.1, 0.42) });
  for (let i = 0; i < 9; i++) p.scratch(R() * BASE, R() * BASE, rr(60, 200), rr(1.2, 1.9), rr(0.6, 1.1), { a: '#8f9190', h: 0.42, r: 0.42, m: 0.35, al: rr(0.2, 0.5) });
  p.over('a', cloud(n.mid, 256, [30, 26, 20], 0.55, 1.6), 0.2, 2);
  for (let i = 0; i < 14; i++) { const x = R() * BASE, y = R() * BASE, q = rr(2, 9); p.chip(x, y, q * 1.5, { a: '#6a3a1a', r: 0.85, m: 0.2, al: 0.6 }); p.chip(x, y, q, { a: pick(['#5a2e14', '#7a4420', '#3f2413']), h: 0.35, r: 0.95, m: 0 }); }
  return p.done({ depth: 0.014, fine: n.fine, F: n.F, fineAmp: 0.000035, roughAmp: 0.05, soft: S / 512 });
}
/** Per-pixel sets: wood grain along v (1 m) and loop pile (2 m). */
function wood(S: number, n: Noise): Surface {
  const c = canvas(S), g = c.getContext('2d')!, d = g.createImageData(S, S), h = new Float32Array(S * S), r = new Float32Array(S * S), F = n.F, warp = fbm(256, 3, 3, 71, 2), long = fbm(256, 64, 2, 72, 4);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
    const u = x / S, v = y / S, a = (Math.floor(v * 256) & 255) * 256 + (Math.floor(u * 256) & 255), x2 = Math.floor(u * 1024) & 255, streak = long[((Math.floor(v * 256) & 255) << 8) + x2];
    const w = u * 17 + warp[a] * 0.42 + Math.sin(u * 6.283) * 0.8, ring = Math.sin(w * 6.283), wide = 0.5 + 0.5 * Math.sin(u * 6.283 * 3 + 1), e = ring > 0.2 ? (ring - 0.2) * 1.25 * wide : 0, pore = n.fine[(Math.floor(v * F * 0.12) % F) * F + Math.floor(u * F) % F], L = 0.8 - e * 0.1 + streak * 0.07 - (pore > 0.7 ? 0.07 : 0);
    d.data[i * 4] = 236 * L; d.data[i * 4 + 1] = 211 * L * (1 - e * 0.05); d.data[i * 4 + 2] = 172 * L * (1 - e * 0.1); d.data[i * 4 + 3] = 255; h[i] = -e * 0.0003 - (pore > 0.7 ? 0.0004 : 0) + streak * 0.0001; r[i] = 0.42 + e * 0.08 + (pore > 0.7 ? 0.15 : 0) + n.low[a] * 0.1;
  }
  g.putImageData(d, 0, 0); g.scale(S / BASE, S / BASE); seed = 77; g.globalAlpha = 0.3; g.drawImage(cloud(n.low, 256, [40, 22, 8], 0.2, 2), 0, 0, BASE, BASE); g.globalAlpha = 1; g.lineCap = 'round';
  for (let i = 0; i < 40; i++) { g.globalAlpha = rr(0.1, 0.4); g.strokeStyle = pick(['#2a1608', '#fff0d8']); g.lineWidth = rr(0.6, 2); const x = rr(60, 960), y = rr(60, 960); g.beginPath(); g.moveTo(x, y); g.lineTo(x + rr(-60, 60), y + rr(-60, 60)); g.stroke(); } g.globalAlpha = 1;
  return pack(c, h, r, null, S, 1, n.fine, F, 0.05);
}
function carpet(S: number, n: Noise): Surface {
  const c = canvas(S), g = c.getContext('2d')!, d = g.createImageData(S, S), h = new Float32Array(S * S), r = new Float32Array(S * S).fill(0.97), F = n.F, k = Math.max(3, Math.round(S / 200)), rows = Math.round(S / k), kk = S / rows;
  for (let y = 0, i = 0; y < S; y++) { const j = Math.floor(y / kk), fy = (y / kk - j) * 2 - 1; for (let x = 0; x < S; x++, i++) {
    const xx = x / kk + (j % 2) * 0.5, ii = Math.floor(xx), fx = (xx - ii) * 2 - 1, b = Math.max(0, 1 - fx * fx * 0.8 - fy * fy * 0.8), id = n.fine[((j * 97) % F) * F + (((ii % rows) * 57) % F)], L = 0.42 + b * 0.36 + id * 0.12 + n.fine[(y % F) * F + x % F] * 0.05;
    d.data[i * 4] = 214 * L; d.data[i * 4 + 1] = 222 * L; d.data[i * 4 + 2] = 208 * L; d.data[i * 4 + 3] = 255; h[i] = b * 0.0025 + id * 0.0006; } }
  g.putImageData(d, 0, 0); g.globalAlpha = 0.24; g.drawImage(cloud(n.low, 256, [18, 20, 12], 0.05, 1.6), 0, 0, S, S); g.globalAlpha = 0.14; g.drawImage(cloud(n.mid, 256, [230, 225, 200], 0.5, 1.5), 0, 0, S, S); g.globalAlpha = 1;
  return pack(c, h, r, null, S, 2, n.fine, F, 0.02);
}

export function buildSurfaces(q: Quality): Record<SurfaceName, Surface> & { ms: number; mb: number } {
  const t = performance.now(), S = q === 'low' ? 512 : 1024, B = q === 'high' ? 2048 : S, n = new Noise(q === 'low' ? 512 : 1024);
  const s = { wall: wall(B, n), vct: vct(B, n), floorwood: floorwood(B, n), carpet: carpet(S, n), ceil: ceil(S, n), paint: paint(S, n), metal: metal(S, n), wood: wood(S, n) };
  if (q === 'low') for (const x of Object.values(s)) for (const t of [x.map, x.normalMap, x.roughnessMap]) t.anisotropy = 4;
  let px = 0; for (const x of Object.values(s)) px += (x.map.image as { width: number }).width ** 2 * 3;
  return Object.assign(s, { ms: performance.now() - t, mb: Math.round(px * 4 * 1.33 / 1048576) });
}
