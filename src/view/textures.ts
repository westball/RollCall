/** Signs, papers, spines and screens, painted at load. The tiling materials are in surfaces.ts. */
import * as THREE from 'three';
import type { UV } from './build.ts';
import type { Quality } from './surfaces.ts';

type C2 = CanvasRenderingContext2D;
let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rr = (a: number, b: number) => a + (b - a) * R();
const pick = <T>(a: readonly T[]) => a[Math.floor(R() * a.length)];
export const SLAB = 'Graduate, "Rockwell", Georgia, serif', TYPE = '"Courier Prime", "Courier New", monospace', HAND = '"Gochi Hand", "Comic Sans MS", cursive';
export const BLUE = '#4fc3ff';

function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function speckle(g: C2, w: number, h: number, n: number, cols: string[], a: number, s = 2) { for (let i = 0; i < n; i++) { g.globalAlpha = a * R(); g.fillStyle = pick(cols); g.fillRect(R() * w, R() * h, rr(0.5, s), rr(0.5, s)); } g.globalAlpha = 1; }
function stains(g: C2, w: number, h: number, n: number, col: string, a: number, r0 = 20, r1 = 120) {
  for (let i = 0; i < n; i++) { const x = R() * w, y = R() * h, r = rr(r0, r1); for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { if (x + ox + r < 0 || x + ox - r > w || y + oy + r < 0 || y + oy - r > h) continue; const q = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); q.addColorStop(0, col); q.addColorStop(1, 'transparent'); g.globalAlpha = a; g.fillStyle = q; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2); } } g.globalAlpha = 1;
}
function finish(c: HTMLCanvasElement, repeat = true) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
export type AtlasName = keyof ReturnType<typeof atlasSpec>;
const paper = (g: C2, w: number, h: number, c = '#efe6cf') => { g.fillStyle = c; g.fillRect(0, 0, w, h); stains(g, w, h, 4, '#8a6a35', 0.18, 20, w * 0.6); };
const txt = (g: C2, s: string, x: number, y: number, size: number, font: string, col: string, align: CanvasTextAlign = 'center', max?: number) => { g.font = `${size}px ${font}`; g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y, max); };
/** The Echo symbol: a dot answering with arcs. */
export function echoSymbol(g: C2, x: number, y: number, s: number, col: string) { g.strokeStyle = g.fillStyle = col; g.lineWidth = s * 0.13; g.lineCap = 'round'; g.beginPath(); g.arc(x - s * 0.45, y, s * 0.17, 0, 7); g.fill(); for (const r of [0.42, 0.72, 1.02]) { g.beginPath(); g.arc(x - s * 0.45, y, s * r, -0.75, 0.75); g.stroke(); } }
function pulseSymbol(g: C2, x: number, y: number, s: number, col: string) { g.fillStyle = col; g.beginPath(); for (const [a, b] of [[0.15, -1], [-0.6, 0.15], [-0.05, 0.15], [-0.2, 1], [0.6, -0.2], [0.05, -0.2]]) g.lineTo(x + a * s, y + b * s); g.fill(); }
function hand4(g: C2, x: number, y: number, s: number, col: string, a = 0.9) { g.fillStyle = col; g.strokeStyle = col; g.lineCap = 'round'; g.globalAlpha = a; g.beginPath(); g.ellipse(x, y, s * 0.3, s * 0.34, 0, 0, 7); g.fill(); g.lineWidth = s * 0.13; for (const [q, l] of [[-0.55, 0.95], [-0.15, 1.2], [0.25, 1.1], [0.85, 0.75]]) { g.beginPath(); g.moveTo(x + Math.sin(q) * s * 0.2, y - Math.cos(q) * s * 0.2); g.lineTo(x + Math.sin(q) * s * l, y - Math.cos(q) * s * l); g.stroke(); g.beginPath(); g.arc(x + Math.sin(q) * s * l, y - Math.cos(q) * s * l, s * 0.1, 0, 7); g.fill(); } g.globalAlpha = 1; }
function figure(g: C2, x: number, y: number, s: number, arms: number, col: string, ring = false) {
  g.strokeStyle = g.fillStyle = col; g.lineWidth = s * 0.07; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x, y - s * 0.55); g.lineTo(x, y); g.moveTo(x, y); g.lineTo(x - s * 0.2, y + s * 0.6); g.moveTo(x, y); g.lineTo(x + s * 0.2, y + s * 0.6);
  for (let i = 0; i < arms; i++) for (const d of [-1, 1]) { const yy = y - s * (0.42 - i * 0.16), up = i % 2 ? 0.25 : -0.3; g.moveTo(x, yy); g.lineTo(x + d * s * 0.32, yy + s * up * 0.5); g.lineTo(x + d * s * 0.55, yy + s * up * (i % 2 ? 1.8 : 1)); } g.stroke();
  g.beginPath(); g.arc(x, y - s * 0.75, s * 0.19, 0, 7); if (ring) { g.strokeStyle = '#2f9fe0'; g.lineWidth = s * 0.09; g.stroke(); } else { g.fillStyle = '#f2d2b0'; g.fill(); g.lineWidth = s * 0.03; g.stroke(); }
}
const BOOK = ['#6a2c26', '#2b4350', '#a3823c', '#3b4d34', '#54405c', '#8e4a2c', '#bfb08c', '#222d3c', '#6f3344', '#41625c', '#4c3423', '#8c7449', '#33302c', '#7b7566', '#5d2320', '#2f3f2c'];
const TITLES = ['ALGEBRA II', 'NORTHERN BIRDS', 'THE DEEP', 'CIVICS', 'WORLD ATLAS', 'COLLECTED POEMS', 'TIDES', 'ELEMENTS', 'HER OWN VOICE', 'GRAMMAR', 'SMALL ENGINES', 'THE QUIET HOUR', 'FIELD GUIDE', 'WINTER', 'LATIN ROOTS', 'ECHO', 'BRIDGES', 'ANSWERS'];
/** One worn spine filling w by h. */
function spine(g: C2, w: number, h: number, i: number, sam = false) {
  const c = sam ? '#23465c' : BOOK[i % BOOK.length], dark = 'rgba(0,0,0,.45)', foil = pick(['rgba(214,184,112,.85)', 'rgba(230,224,204,.75)', 'rgba(214,184,112,.7)', 'rgba(20,16,12,.7)']), t = sam ? 'SAM' : TITLES[(i * 5) % TITLES.length];
  g.fillStyle = c; g.fillRect(0, 0, w, h); speckle(g, w, h, 260, ['#000', '#fff', '#8a7a5a'], 0.13, 2);
  const kind = sam ? 0 : i % 4; g.fillStyle = foil;
  if (kind === 0) { for (const y of [0.05, 0.075, 0.2, 0.78, 0.93]) g.fillRect(0, h * y, w, h * 0.008 + 0.7); }
  else if (kind === 1) { g.fillStyle = dark; g.fillRect(0, h * 0.14, w, h * 0.2); g.fillStyle = foil; g.fillRect(0, h * 0.135, w, 1.2); g.fillRect(0, h * 0.34, w, 1.2); }
  else if (kind === 2) { for (let k = 1; k < 6; k++) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, h * k / 6 + 2, w, 3); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(0, h * k / 6 - 2, w, 3); } }
  else { g.fillStyle = '#d8cfb8'; g.fillRect(0, h * 0.1, w, h * 0.5); }
  g.save(); g.translate(w / 2, sam ? h * 0.48 : kind === 1 ? h * 0.24 : kind === 3 ? h * 0.35 : h * 0.47); g.rotate(-Math.PI / 2); txt(g, t, 0, 0.5, sam ? w * 0.78 : w * rr(0.36, 0.5), i % 3 ? SLAB : TYPE, sam ? '#f0d796' : kind === 3 ? '#3a2a1c' : foil, 'center', kind === 1 ? h * 0.19 : h * 0.46); g.restore();
  if (!sam && i % 5 !== 1) { g.fillStyle = '#d9d3c0'; g.fillRect(w * 0.12, h * 0.83, w * 0.76, h * 0.085); g.fillStyle = 'rgba(30,26,20,.8)'; for (const y of [0.845, 0.868, 0.89]) g.fillRect(w * 0.24, h * y, w * rr(0.3, 0.52), 1.5); }
  // rubbed edges and a round back
  const q = g.createLinearGradient(0, 0, w, 0); q.addColorStop(0, 'rgba(0,0,0,.55)'); q.addColorStop(0.22, 'rgba(255,255,255,.07)'); q.addColorStop(0.5, 'rgba(255,255,255,.1)'); q.addColorStop(1, 'rgba(0,0,0,.5)'); g.fillStyle = q; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 9; k++) { g.globalAlpha = rr(0.15, 0.5); g.fillStyle = '#c9bb9c'; const top = R() < 0.5; g.fillRect(R() * w, top ? 0 : h - 3, rr(2, 8), rr(1, 4)); } g.globalAlpha = 1;
}
const scrawl = (g: C2, x: number, y: number, w: number, n: number, gap: number, col: string, th = 1.6) => { g.strokeStyle = col; g.lineWidth = th; for (let i = 0; i < n; i++) { g.beginPath(); const l = w * (i === n - 1 ? rr(0.3, 0.6) : rr(0.82, 1)); g.moveTo(x, y + i * gap); for (let k = 0; k < l; k += 4) g.lineTo(x + k, y + i * gap + rr(-1.6, 1.6)); g.stroke(); } };
/** Loose papers. */
function leaf(g: C2, n: number) {
  const W = 120, H = 156; paper(g, W, H, ['#ece5d0', '#e9e4d6', '#e8dfae', '#e6e2d6', '#d8e0df', '#ece6d6', '#e9d9c6', '#eae5d5'][n]); const ink = '#2b2a2c';
  if (n === 0) { g.strokeStyle = 'rgba(110,140,170,.6)'; g.lineWidth = 0.8; for (let y = 26; y < H; y += 9) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); } g.strokeStyle = 'rgba(190,80,70,.6)'; g.beginPath(); g.moveTo(20, 0); g.lineTo(20, H); g.stroke(); scrawl(g, 26, 23, 86, 11, 9, 'rgba(40,50,110,.8)', 1.3); }
  if (n === 1) { txt(g, 'NOTICE', 60, 17, 17, SLAB, ink); g.fillStyle = ink; g.fillRect(10, 28, 100, 1.4); ['Students who do not', 'answer the roll will', 'be marked ABSENT.', '', 'Absent students must', 'report to Room 104', 'until they answer.'].forEach((t, i) => txt(g, t, 10, 42 + i * 13, 8.6, TYPE, ink, 'left')); scrawl(g, 66, 142, 40, 1, 4, ink, 1.4); }
  if (n === 2) { txt(g, 'LUNCH', 60, 16, 17, SLAB, '#6a2a1a'); ['MON  soup', 'TUE  soup', 'WED  soup', 'THU  soup', 'FRI  none'].forEach((t, i) => txt(g, t, 14, 40 + i * 21, 13, TYPE, ink, 'left')); }
  if (n === 3) { txt(g, 'LOST CAT', 60, 17, 17, SLAB, '#7a1d1d'); g.fillStyle = '#a49d8c'; g.fillRect(18, 30, 84, 74); g.fillStyle = '#2d2a26'; g.beginPath(); g.ellipse(60, 84, 24, 17, 0, 0, 7); g.ellipse(60, 62, 13, 11, 0, 0, 7); g.moveTo(48, 58); g.lineTo(50, 42); g.lineTo(58, 53); g.moveTo(72, 58); g.lineTo(70, 42); g.lineTo(62, 53); g.fill(); txt(g, 'answers to', 60, 118, 10, TYPE, ink); txt(g, 'any name', 60, 134, 15, HAND, ink); }
  if (n === 4) { txt(g, 'BELL TIMES', 60, 13, 12, SLAB, ink); g.strokeStyle = 'rgba(30,40,50,.7)'; g.lineWidth = 0.9; for (let y = 24; y <= 144; y += 15) { g.beginPath(); g.moveTo(8, y); g.lineTo(112, y); g.stroke(); } for (const x of [8, 40, 112]) { g.beginPath(); g.moveTo(x, 24); g.lineTo(x, 144); g.stroke(); } for (let i = 0; i < 8; i++) { txt(g, String(i + 1), 24, 32 + i * 15, 9, TYPE, ink); g.fillStyle = 'rgba(40,40,44,.5)'; g.fillRect(46, 30 + i * 15, rr(26, 58), 3); } }
  if (n === 5) { scrawl(g, 12, 20, 92, 4, 11, 'rgba(30,30,36,.75)'); for (let i = 0; i < 3; i++) { g.strokeStyle = 'rgba(30,30,36,.7)'; g.strokeRect(14 + i * 33, 66, 24, 24); } scrawl(g, 12, 106, 92, 4, 11, 'rgba(30,30,36,.75)'); txt(g, 'F', 98, 22, 34, HAND, '#b3261c'); g.strokeStyle = '#b3261c'; g.lineWidth = 2; g.beginPath(); g.arc(98, 21, 17, 0, 7); g.stroke(); }
  if (n === 6) { txt(g, 'CHESS CLUB', 60, 20, 15, SLAB, '#4a2418'); for (let i = 0; i < 16; i++) { g.fillStyle = (i + (i >> 2)) % 2 ? '#3a2a20' : '#cdbb9a'; g.fillRect(26 + (i % 4) * 17, 38 + (i >> 2) * 17, 17, 17); } txt(g, 'one member', 60, 124, 12, TYPE, ink); txt(g, 'needed', 60, 138, 12, TYPE, ink); }
  if (n === 7) { txt(g, 'SIGN UP', 60, 16, 15, SLAB, ink); for (let i = 0; i < 7; i++) { g.fillStyle = 'rgba(40,40,44,.5)'; g.fillRect(12, 46 + i * 16, 96, 1); txt(g, ['Kit M.', 'June O.', 'Sam', 'Sam', 'Sam', 'sam', 'SAm'][i], 16, 39 + i * 16, 13, HAND, i > 2 ? '#274a86' : '#333', 'left'); } }
  const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(60,44,20,.22)'); g.fillStyle = q; g.fillRect(0, 0, W, H);
}
const photo = (g: C2, w: number, h: number, n: number) => { g.fillStyle = '#b9b19c'; g.fillRect(0, 0, w, h); g.fillStyle = '#55524a'; g.fillRect(7, 7, w - 14, h - 24); for (let i = 0; i < n; i++) { const c = Math.ceil(n / 2), x = 16 + (i % c + 0.5 + (i >= c ? 0.4 : 0)) * (w - 40) / c, y = i >= c ? h * 0.34 : h * 0.55; g.fillStyle = '#26241f'; g.fillRect(x - 8, y + 7, 16, h * 0.2); g.fillStyle = '#a79d88'; g.beginPath(); g.arc(x, y, 6.5, 0, 7); g.fill(); if (i === n - 2) { g.strokeStyle = BLUE; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 4, 0, 7); g.stroke(); } } g.fillStyle = 'rgba(40,34,24,.8)'; g.fillRect(w * 0.25, h - 11, w * 0.5, 4); };
const rust = (g: C2, w: number, h: number) => { g.clearRect(0, 0, w, h); for (let i = 0; i < 1500; i++) { const y = 1 - R() ** 2.4, x = R(), k = Math.sin(x * 9 + 1) * 0.5 + Math.sin(x * 23) * 0.3 + 1; if (R() > k * 0.75) continue; g.fillStyle = pick(['#5a3015', '#6e3f1c', '#42240f', '#7d4a22']); g.globalAlpha = rr(0.7, 1); const q = rr(0.8, 4.5) * y; g.fillRect(x * w, y * h, q, q * rr(0.7, 1.6)); } g.globalAlpha = 1; };
function books(g: C2, w: number, h: number, sam = false) {
  g.fillStyle = '#120c08'; g.fillRect(0, 0, w, h); let x = 2;
  while (x < w - 8) {
    if (!sam && R() < 0.05) { x += rr(8, 26); continue; }
    const bw = rr(9, 24), bh = h * rr(0.66, 0.95), c = sam ? '#23465c' : pick(BOOK), lean = !sam && R() < 0.06 ? 0.13 : 0;
    g.save(); g.translate(x, h); g.rotate(lean); g.fillStyle = c; g.fillRect(0, -bh, bw, bh);
    const q = g.createLinearGradient(0, 0, bw, 0); q.addColorStop(0, 'rgba(0,0,0,.5)'); q.addColorStop(0.35, 'rgba(255,255,255,.2)'); q.addColorStop(1, 'rgba(0,0,0,.45)'); g.fillStyle = q; g.fillRect(0, -bh, bw, bh);
    g.fillStyle = sam || R() < 0.6 ? 'rgba(240,215,150,.8)' : 'rgba(255,255,255,.6)'; g.fillRect(1.5, -bh * 0.9, bw - 3, 2); g.fillRect(1.5, -bh * 0.18, bw - 3, 2);
    if (sam) { g.rotate(-Math.PI / 2); txt(g, 'SAM', bh * 0.55, bw / 2, bw * 0.72, SLAB, '#f0d796'); } else if (bw > 12) { g.globalAlpha = 0.7; for (let y = bh * 0.3; y < bh * 0.75; y += 6) g.fillRect(bw * 0.38, -y, bw * 0.24, 3.4); g.globalAlpha = 1; }
    g.restore(); x += bw + (lean ? 12 : 0.8);
  }
  const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, 'rgba(0,0,0,.75)'); s.addColorStop(0.3, 'transparent'); g.fillStyle = s; g.fillRect(0, 0, w, h);
}
function poster(g: C2, w: number, h: number, bg: string, title: string, sub: string, ink: string, draw: (g: C2) => void) { g.fillStyle = bg; g.fillRect(0, 0, w, h); draw(g); txt(g, title, w / 2, h * 0.12, h * 0.1, SLAB, ink, 'center', w * 0.9); txt(g, sub, w / 2, h * 0.93, h * 0.05, TYPE, ink, 'center', w * 0.9); stains(g, w, h, 4, '#2a1a08', 0.25, 10, w * 0.5); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, h * 0.5, w, 2); }
function glowBox(g: C2, w: number, h: number) { const q = g.createRadialGradient(w / 2, h / 2, h * 0.1, w / 2, h / 2, w * 0.6); q.addColorStop(0, 'rgba(255,255,255,.2)'); q.addColorStop(1, 'rgba(0,0,0,.4)'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 2; g.strokeRect(5, 5, w - 10, h - 10); }
function sign(g: C2, w: number, h: number, bg: string, s: string, col: string, size = 0.62) { g.fillStyle = bg; g.fillRect(0, 0, w, h); glowBox(g, w, h); txt(g, s, w / 2, h * 0.54, h * size, SLAB, col, 'center', w * 0.92); }
function lockerDoor(g: C2, w: number, h: number, dent: boolean) {
  const q = g.createLinearGradient(0, 0, w, 0); q.addColorStop(0, '#9a9a9a'); q.addColorStop(0.1, '#eee'); q.addColorStop(0.9, '#ddd'); q.addColorStop(1, '#777'); g.fillStyle = q; g.fillRect(0, 0, w, h);
  g.fillStyle = '#2b2b2b'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 2.5, h); g.fillRect(w - 2.5, 0, 2.5, h);
  for (const y of [0.07, 0.1, 0.13, 0.86, 0.89, 0.92]) { g.fillStyle = '#333'; g.fillRect(w * 0.25, h * y, w * 0.5, h * 0.011); g.fillStyle = '#fff'; g.fillRect(w * 0.25, h * (y + 0.011), w * 0.5, 2); }
  g.fillStyle = '#e8e4d6'; g.fillRect(w * 0.38, h * 0.2, w * 0.24, h * 0.022); g.fillStyle = '#444'; g.fillRect(w * 0.72, h * 0.42, w * 0.12, h * 0.1); g.fillStyle = '#b9bab5'; g.fillRect(w * 0.755, h * 0.44, w * 0.05, h * 0.045);
  if (dent) { g.save(); g.translate(w * 0.42, h * 0.33); g.rotate(-0.12); g.fillStyle = '#e4e0d2'; g.fillRect(-15, -19, 30, 38); g.fillStyle = '#8a8a86'; for (let i = 0; i < 4; i++) g.fillRect(-10, -11 + i * 7, 20 - i * 3, 1.6); g.restore(); }
  speckle(g, w, h, 26, ['#6a5a4a', '#8a8078'], 0.5, 2); const f = g.createLinearGradient(0, h * 0.9, 0, h); f.addColorStop(0, 'rgba(70,45,28,0)'); f.addColorStop(1, 'rgba(70,45,28,.55)'); g.fillStyle = f; g.fillRect(0, h * 0.9, w, h * 0.1);
}
/** name: [w, h, painter] */
const atlasSpec = () => {
  const drawing = (n: number) => [150, 190, (g: C2) => { paper(g, 150, 190, '#f3efe2'); g.fillStyle = '#7ab85a'; g.fillRect(0, 160, 150, 30); g.fillStyle = '#f2c53a'; g.beginPath(); g.arc(20, 22, 15, 0, 7); g.fill(); figure(g, 75, 118, 68, n, ['#3b3bb0', '#a03060', '#30304a', '#111'][n - 1] ?? '#111', n > 2); txt(g, ['My Teacher', 'my techer', 'Ms Vale', 'here'][n - 1], 75, 178, 17, HAND, '#402020'); }] as const;
  return {
    books0: [512, 96, (g: C2) => books(g, 512, 96)], books1: [512, 96, (g: C2) => books(g, 512, 96)], books2: [512, 96, (g: C2) => books(g, 512, 96)], books3: [512, 96, (g: C2) => books(g, 512, 96)], booksSam: [512, 96, (g: C2) => books(g, 512, 96, true)],
    spines: [1024, 210, (g: C2) => { for (let i = 0; i < 32; i++) { g.save(); g.translate(i * 32, 0); g.beginPath(); g.rect(0, 0, 32, 210); g.clip(); spine(g, 32, 210, i); g.restore(); } }], spineSam: [32, 210, (g: C2) => spine(g, 32, 210, 2, true)],
    pages: [32, 32, (g: C2) => { g.fillStyle = '#d8ccae'; g.fillRect(0, 0, 32, 32); for (let i = 0; i < 32; i += 1.5) { g.globalAlpha = rr(0.1, 0.4); g.fillStyle = '#7a6a48'; g.fillRect(i, 0, 0.7, 32); } g.globalAlpha = 1; }],
    lockerA: [128, 480, (g: C2) => lockerDoor(g, 128, 480, false)], lockerB: [128, 480, (g: C2) => lockerDoor(g, 128, 480, true)],
    book: [512, 200, (g: C2) => { g.fillStyle = '#2a1405'; g.fillRect(0, 0, 512, 200); for (const d of [-1, 1]) { g.save(); g.translate(256, 0); g.scale(d, 1); g.fillStyle = '#ffd98a'; g.beginPath(); g.moveTo(5, 44); g.bezierCurveTo(60, 4, 140, 10, 215, 28); g.lineTo(215, 146); g.bezierCurveTo(140, 126, 60, 124, 5, 160); g.fill(); g.strokeStyle = '#a9622a'; g.lineWidth = 5; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(24, 62 + i * 23); g.bezierCurveTo(70, 34 + i * 23, 130, 36 + i * 23, 196, 50 + i * 23); g.stroke(); } g.restore(); } txt(g, 'LIBRARY', 256, 178, 34, SLAB, '#ffe9b8'); }],
    signScience: [512, 110, (g: C2) => { g.fillStyle = '#0c3b66'; g.fillRect(0, 0, 512, 110); glowBox(g, 512, 110); txt(g, 'SCIENCE', 300, 60, 62, SLAB, '#dff3ff'); g.fillStyle = '#7fd4ff'; g.beginPath(); g.moveTo(24, 55); g.lineTo(84, 16); g.lineTo(84, 40); g.lineTo(120, 40); g.lineTo(120, 70); g.lineTo(84, 70); g.lineTo(84, 94); g.fill(); }],
    signScienceR: [512, 110, (g: C2) => { g.fillStyle = '#0c3b66'; g.fillRect(0, 0, 512, 110); glowBox(g, 512, 110); txt(g, 'SCIENCE', 212, 60, 62, SLAB, '#dff3ff'); g.save(); g.translate(512, 0); g.scale(-1, 1); g.fillStyle = '#7fd4ff'; g.beginPath(); g.moveTo(24, 55); g.lineTo(84, 16); g.lineTo(84, 40); g.lineTo(120, 40); g.lineTo(120, 70); g.lineTo(84, 70); g.lineTo(84, 94); g.fill(); g.restore(); }],
    signSci: [320, 90, (g: C2) => sign(g, 320, 90, '#0c3b66', 'SCIENCE', '#dff3ff')], signAV: [300, 90, (g: C2) => sign(g, 300, 90, '#5b2a12', 'A / V BOOTH', '#ffd9a0', 0.42)], signGym: [260, 90, (g: C2) => sign(g, 260, 90, '#6b1717', 'GYM', '#ffd36b')], sign104: [150, 90, (g: C2) => sign(g, 150, 90, '#22201d', '104', '#f2e6c8')],
    exit: [220, 90, (g: C2) => { g.fillStyle = '#1c1c1c'; g.fillRect(0, 0, 220, 90); txt(g, 'EXIT', 110, 50, 66, SLAB, '#fff'); }],
    clock: [200, 200, (g: C2) => { g.fillStyle = '#1a1714'; g.beginPath(); g.arc(100, 100, 99, 0, 7); g.fill(); g.fillStyle = '#f3ecd8'; g.beginPath(); g.arc(100, 100, 88, 0, 7); g.fill(); for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI * 2; txt(g, String(i), 100 + Math.sin(a) * 68, 101 - Math.cos(a) * 68, 25, SLAB, '#1a1714'); } g.strokeStyle = '#1a1714'; g.lineCap = 'round'; g.lineWidth = 8; g.beginPath(); g.moveTo(100, 100); g.lineTo(140, 120); g.stroke(); g.lineWidth = 5; g.beginPath(); g.moveTo(100, 100); g.lineTo(130, 46); g.stroke(); }],
    flag: [130, 90, (g: C2) => { for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#e8dcc2' : '#8a2a26'; g.fillRect(0, i * 10, 130, 10); } g.fillStyle = '#26365c'; g.fillRect(0, 0, 56, 50); }],
    map: [330, 210, (g: C2) => { g.fillStyle = '#8fb3b8'; g.fillRect(0, 0, 330, 210); for (const [x, y, r, c] of [[70, 70, 44, '#c9a95a'], [100, 145, 30, '#a5b060'], [175, 60, 30, '#c98a5a'], [180, 120, 38, '#d0b060'], [240, 65, 52, '#8fa860'], [280, 155, 24, '#c97a50']] as const) { g.fillStyle = c; g.beginPath(); for (let a = 0; a < 6.3; a += 0.45) g.lineTo(x + Math.cos(a) * r * rr(0.7, 1.25), y + Math.sin(a) * r * rr(0.6, 1)); g.fill(); } g.strokeStyle = 'rgba(255,255,255,.35)'; for (let i = 30; i < 330; i += 30) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 210); g.stroke(); } g.strokeStyle = '#5a3a1a'; g.lineWidth = 8; g.strokeRect(0, 0, 330, 210); }],
    pHang: [200, 280, (g: C2) => poster(g, 200, 280, '#d9822b', 'HANG IN THERE', 'ONLY 40 MINUTES LEFT', '#2a1405', g => { g.strokeStyle = '#2a1405'; g.lineWidth = 7; g.beginPath(); g.moveTo(0, 80); g.lineTo(200, 74); g.stroke(); figure(g, 100, 168, 90, 1, '#2a1405'); })],
    pListen: [200, 280, (g: C2) => poster(g, 200, 280, '#2f5d62', 'LISTEN', 'GOOD STUDENTS ANSWER', '#f2e2b8', g => { g.fillStyle = '#f2e2b8'; g.beginPath(); g.ellipse(100, 150, 46, 66, 0.15, 0, 7); g.fill(); g.strokeStyle = '#2f5d62'; g.lineWidth = 9; g.beginPath(); g.arc(104, 138, 26, 3.6, 7.6); g.stroke(); g.beginPath(); g.arc(98, 160, 14, 5, 9); g.stroke(); })],
    pDance: [200, 280, (g: C2) => poster(g, 200, 280, '#7d2f55', 'WINTER DANCE', 'FRIDAY  7 PM  GYM', '#ffe3c2', g => { for (let i = 0; i < 26; i++) { g.fillStyle = pick(['#ffd36b', '#ff9a6b', '#8fd4e8']); g.beginPath(); g.arc(R() * 200, 56 + R() * 170, rr(2, 9), 0, 7); g.fill(); } figure(g, 72, 165, 74, 1, '#ffe3c2'); figure(g, 130, 165, 74, 1, '#ffe3c2'); })],
    pMissing: [200, 280, (g: C2) => { paper(g, 200, 280, '#f0ead9'); txt(g, 'ABSENT', 100, 32, 40, SLAB, '#8a1d1d'); g.fillStyle = '#b9b2a0'; g.fillRect(40, 58, 120, 130); g.fillStyle = '#5a5548'; g.beginPath(); g.arc(100, 112, 30, 0, 7); g.fill(); g.beginPath(); g.ellipse(100, 186, 50, 40, 0, Math.PI, 0); g.fill(); txt(g, 'Have you seen', 100, 212, 19, TYPE, '#222'); txt(g, 'MS. VALE?', 100, 236, 26, TYPE, '#222'); txt(g, 'last seen in Room 104', 100, 262, 14, TYPE, '#222'); }],
    bones: [200, 340, (g: C2) => { paper(g, 200, 340, '#e6e2d0'); txt(g, 'THE SKELETON', 100, 22, 20, SLAB, '#333'); g.strokeStyle = '#3a3a3a'; g.lineCap = 'round'; const l = (w: number, ...p: number[]) => { g.lineWidth = w; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); }; g.fillStyle = '#3a3a3a'; g.beginPath(); g.ellipse(100, 62, 17, 22, 0, 0, 7); g.fill(); g.fillStyle = '#e6e2d0'; g.beginPath(); g.arc(94, 60, 4, 0, 7); g.arc(107, 60, 4, 0, 7); g.fill(); l(6, 100, 84, 100, 190); for (let i = 0; i < 6; i++) { g.lineWidth = 3; g.beginPath(); g.ellipse(100, 108 + i * 11, 27 - i, 7, 0, 0, 7); g.stroke(); } l(9, 82, 196, 118, 196); for (const d of [-1, 1]) { l(5, 100 + d * 13, 198, 100 + d * 18, 255, 100 + d * 16, 315); l(5, 100, 98, 100 + d * 36, 110, 100 + d * 44, 150, 100 + d * 50, 192); l(4, 100, 124, 100 + d * 48, 104, 100 + d * 80, 66, 100 + d * 88, 34); } g.strokeStyle = '#2f9fe0'; g.lineWidth = 3; g.beginPath(); g.arc(100, 122, 58, 0, 7); g.stroke(); txt(g, '?', 176, 130, 36, HAND, '#2f9fe0'); }],
    periodic: [360, 210, (g: C2) => { g.fillStyle = '#e8e4d6'; g.fillRect(0, 0, 360, 210); const c = ['#d98c6a', '#e2c46c', '#8fb58a', '#7fa8c4', '#b18fc0']; for (let y = 0; y < 7; y++) for (let x = 0; x < 18; x++) { if ((y === 0 && x > 0 && x < 17) || (y < 3 && x > 1 && x < 12)) continue; g.fillStyle = c[(x * 3 + (y >> 1)) % 5]; g.fillRect(9 + x * 19, 30 + y * 23, 17, 21); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(13 + x * 19, 37 + y * 23, 8, 7); } txt(g, 'THE ELEMENTS', 180, 16, 18, SLAB, '#333'); g.strokeStyle = BLUE; g.lineWidth = 5; g.strokeRect(9 + 7 * 19, 30 + 5 * 23, 17, 21); }],
    diagram: [300, 330, (g: C2) => { g.fillStyle = '#cfe0e2'; g.fillRect(0, 0, 300, 330); stains(g, 300, 330, 6, '#123', 0.3, 20, 120); g.strokeStyle = '#10222c'; g.lineWidth = 7; const shell = (x: number, y: number, open: boolean) => { for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; g.fillStyle = '#10222c'; g.beginPath(); g.ellipse(x + Math.cos(a) * (open ? 40 : 17), y + Math.sin(a) * (open ? 40 : 17), 17, 11, a, 0, 7); g.fill(); } g.fillStyle = open ? '#e8622a' : '#10222c'; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill(); }; echoSymbol(g, 62, 88, 44, '#1286cc'); shell(212, 88, false); g.fillStyle = '#10222c'; const arrow = (x: number, y: number) => { g.beginPath(); g.moveTo(x, y - 13); g.lineTo(x + 24, y); g.lineTo(x, y + 13); g.fill(); }; arrow(124, 88); pulseSymbol(g, 62, 236, 46, '#e8622a'); arrow(124, 236); shell(212, 236, true); g.fillRect(14, 160, 272, 4); txt(g, '1', 24, 26, 34, HAND, '#10222c'); txt(g, '2', 24, 182, 34, HAND, '#10222c'); }],
    echo: [120, 120, (g: C2) => { g.fillStyle = '#061a28'; g.fillRect(0, 0, 120, 120); g.strokeStyle = BLUE; g.lineWidth = 5; g.strokeRect(5, 5, 110, 110); echoSymbol(g, 58, 60, 44, '#bfeaff'); }],
    hand: [200, 220, (g: C2) => { g.clearRect(0, 0, 200, 220); hand4(g, 100, 150, 100, '#3fb4ff', 0.75); }],
    rack0: [240, 200, (g: C2) => { g.fillStyle = '#15171a'; g.fillRect(0, 0, 240, 200); for (let y = 6; y < 196; y += 48) { g.fillStyle = '#26292e'; g.fillRect(5, y, 230, 43); for (let i = 0; i < 9; i++) { g.fillStyle = pick(['#ff5a3a', '#ffb23a', '#3aa0ff', '#333', '#333']); g.beginPath(); g.arc(18 + i * 13, y + 12, 3, 0, 7); g.fill(); } g.fillStyle = '#0c0d0e'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(20 + i * 20, y + 30, 7, 0, 7); g.fill(); } g.fillStyle = '#4a3a12'; g.fillRect(150, y + 7, 76, 30); g.strokeStyle = '#ffcf6a'; g.beginPath(); g.moveTo(188, y + 36); g.lineTo(rr(160, 216), y + 13); g.stroke(); } }],
    monitor: [200, 150, (g: C2) => { g.fillStyle = '#04121a'; g.fillRect(0, 0, 200, 150); g.strokeStyle = '#6fe0ff'; g.lineWidth = 2; g.beginPath(); for (let x = 0; x < 200; x += 2) g.lineTo(x, 70 + Math.sin(x * 0.9) * 38 * Math.exp(-(((x % 100) - 45) ** 2) / 420) * (0.6 + R() * 0.5)); g.stroke(); txt(g, 'SAM  "HERE"', 100, 128, 20, TYPE, '#9fe8ff'); txt(g, 'COPY 2 OF 2', 100, 16, 15, TYPE, '#9fe8ff'); }],
    relay: [220, 260, (g: C2) => { g.fillStyle = '#565a52'; g.fillRect(0, 0, 220, 260); g.strokeStyle = '#2a2c28'; g.lineWidth = 6; g.strokeRect(8, 8, 204, 244); txt(g, 'EAST WING', 110, 34, 24, SLAB, '#f0c53a'); for (let y = 0; y < 5; y++) for (const x of [50, 134]) { g.fillStyle = '#1c1d1a'; g.fillRect(x, 62 + y * 34, 40, 24); g.fillStyle = '#c9c4b0'; g.fillRect(x + 6 + (y % 2) * 14, 66 + y * 34, 14, 16); } g.fillStyle = '#e8c22a'; g.beginPath(); g.moveTo(110, 228); g.lineTo(126, 252); g.lineTo(94, 252); g.fill(); }],
    
    draw1: drawing(1), draw2: drawing(2), draw3: drawing(3), draw4: drawing(4),
    
    returns: [160, 200, (g: C2) => { g.clearRect(0, 0, 160, 200); g.strokeStyle = '#e8c22a'; g.lineWidth = 9; g.setLineDash([22, 8]); g.strokeRect(12, 12, 136, 150); g.setLineDash([]); txt(g, 'RETURNS', 80, 184, 26, SLAB, '#e8c22a'); }],
    cover: [120, 160, (g: C2) => { g.fillStyle = '#9b2f22'; g.fillRect(0, 0, 120, 160); g.strokeStyle = '#e8c46a'; g.lineWidth = 4; g.strokeRect(8, 8, 104, 144); txt(g, 'VISITORS', 60, 46, 20, SLAB, '#f0dca0'); g.beginPath(); g.arc(60, 96, 24, 0, 7); g.stroke(); }],
    note: [220, 160, (g: C2) => { paper(g, 220, 160, '#f6f0c8'); g.strokeStyle = '#a8c4d8'; for (let y = 30; y < 160; y += 22) { g.beginPath(); g.moveTo(0, y); g.lineTo(220, y); g.stroke(); } ['The projector', 'recorded her. Get', 'the copy from A/V', '           - Kit'].forEach((s, i) => txt(g, s, 14, 26 + i * 33, 27, HAND, '#223a8a', 'left')); }],
    
    
    banner: [420, 170, (g: C2) => { g.fillStyle = '#6b1717'; g.fillRect(0, 0, 420, 170); g.strokeStyle = '#e2ae3f'; g.lineWidth = 8; g.strokeRect(8, 8, 404, 154); txt(g, 'HOME OF THE', 210, 44, 28, SLAB, '#e2ae3f'); txt(g, 'VISITORS', 210, 104, 72, SLAB, '#f5e6c0', 'center', 370); }],
    hazard: [128, 32, (g: C2) => { g.fillStyle = '#d9a92a'; g.fillRect(0, 0, 128, 32); g.fillStyle = '#1b1a18'; for (let i = -32; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 32); g.lineTo(i + 16, 32); g.lineTo(i + 48, 0); g.lineTo(i + 32, 0); g.fill(); } }],
    
    ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map(n => ['sheet' + n, [120, 156, (g: C2) => leaf(g, n)]])) as unknown as Record<`sheet${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7}`, readonly [number, number, (g: C2) => void]>,
    corkOnly: [300, 200, (g: C2) => { g.fillStyle = '#8f6c44'; g.fillRect(0, 0, 300, 200); speckle(g, 300, 200, 5200, ['#5a3c20', '#b99365', '#3e2814', '#a07c50'], 0.75, 2.6); stains(g, 300, 200, 5, '#2a1a0a', 0.22, 30, 90); for (let i = 0; i < 40; i++) { g.fillStyle = '#1c120a'; g.beginPath(); g.arc(R() * 300, R() * 200, 0.9, 0, 7); g.fill(); } }],
    lens2: [256, 128, (g: C2) => { g.fillStyle = '#d6d6d0'; g.fillRect(0, 0, 256, 128); for (const y of [38, 90]) { const q = g.createLinearGradient(0, y - 30, 0, y + 30); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(0.5, '#fff'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, y - 30, 256, 60); } g.globalAlpha = 0.2; g.fillStyle = '#55584f'; for (let x = 0; x < 256; x += 4) g.fillRect(x, 0, 1.2, 128); for (let y = 0; y < 128; y += 4) g.fillRect(0, y, 256, 1.2); g.globalAlpha = 1; stains(g, 256, 128, 5, '#6a6040', 0.3, 10, 46); for (let i = 0; i < 16; i++) { g.fillStyle = 'rgba(30,24,14,.75)'; g.beginPath(); g.ellipse(R() * 256, R() * 128, rr(0.6, 2), rr(0.4, 1.2), R() * 3, 0, 7); g.fill(); } g.strokeStyle = 'rgba(70,70,60,.6)'; g.lineWidth = 5; g.strokeRect(0, 0, 256, 128); }],
    rust0: [128, 64, (g: C2) => rust(g, 128, 64)], rust1: [128, 64, (g: C2) => rust(g, 128, 64)],
    plate: [64, 28, (g: C2) => { g.fillStyle = '#b8b09a'; g.fillRect(0, 0, 64, 28); g.fillStyle = '#d9d2bc'; g.fillRect(4, 4, 56, 20); txt(g, '104', 32, 15, 17, TYPE, '#2a2620'); }], label: [64, 28, (g: C2) => { g.fillStyle = '#6a5226'; g.fillRect(0, 0, 64, 28); g.fillStyle = '#e2d8ba'; g.fillRect(4, 4, 56, 20); txt(g, pick(['Aa - Am', 'Sa - Sa']), 32, 15, 12, TYPE, '#2a2620'); }],
    sticker0: [64, 64, (g: C2) => { g.clearRect(0, 0, 64, 64); g.fillStyle = '#c9b24a'; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill(); g.fillStyle = '#2a2418'; g.beginPath(); g.arc(22, 26, 4, 0, 7); g.arc(42, 26, 4, 0, 7); g.fill(); g.strokeStyle = '#2a2418'; g.lineWidth = 4; g.beginPath(); g.arc(32, 48, 13, 3.5, 5.9); g.stroke(); }],
    sticker1: [64, 64, (g: C2) => { g.fillStyle = '#7a2a24'; g.fillRect(0, 0, 64, 64); txt(g, 'NO', 32, 20, 22, SLAB, '#e6dcc0'); txt(g, 'SIGNAL', 32, 46, 15, SLAB, '#e6dcc0'); }],
    sticker2: [64, 64, (g: C2) => { g.clearRect(0, 0, 64, 64); g.fillStyle = '#d6d0c0'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 - 1.57, q = i % 2 ? 13 : 30; g.lineTo(32 + Math.cos(a) * q, 32 + Math.sin(a) * q); } g.fill(); }],
    sticker3: [64, 64, (g: C2) => { g.fillStyle = '#d9d2c0'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#2f5f86'; g.fillRect(0, 0, 64, 20); txt(g, 'HELLO', 32, 11, 13, SLAB, '#fff'); txt(g, 'Sam', 32, 44, 27, HAND, '#222'); }],
    extLabel: [80, 120, (g: C2) => { g.fillStyle = '#d8d3c4'; g.fillRect(0, 0, 80, 120); g.fillStyle = '#8c1a14'; g.fillRect(0, 0, 80, 26); txt(g, 'FIRE', 40, 14, 20, SLAB, '#f0e8d4'); for (let i = 0; i < 3; i++) { g.fillStyle = '#3a5a80'; g.fillRect(8, 34 + i * 26, 20, 20); scrawl(g, 34, 38 + i * 26, 38, 3, 6, '#444', 1.4); } }],
    extSign: [90, 116, (g: C2) => { g.fillStyle = '#a01c14'; g.fillRect(0, 0, 90, 116); g.strokeStyle = '#efe6d2'; g.lineWidth = 3; g.strokeRect(5, 5, 80, 106); g.fillStyle = '#efe6d2'; g.beginPath(); g.moveTo(36, 40); g.quadraticCurveTo(45, 28, 54, 40); g.lineTo(54, 92); g.lineTo(36, 92); g.fill(); g.fillRect(40, 22, 10, 10); g.fillRect(28, 20, 26, 5); g.fillRect(24, 22, 5, 34); }],
    photo0: [150, 110, (g: C2) => photo(g, 150, 110, 9)], photo1: [90, 118, (g: C2) => photo(g, 90, 118, 5)],
    carve0: [100, 100, (g: C2) => { g.clearRect(0, 0, 100, 100); g.save(); g.translate(50, 50); g.rotate(-0.1); txt(g, 'SAM', 0, -16, 40, HAND, '#3a2310'); txt(g, 'was here', 0, 20, 23, HAND, '#3a2310'); g.restore(); }], carve1: [100, 100, (g: C2) => { g.clearRect(0, 0, 100, 100); g.strokeStyle = '#3a2310'; g.lineWidth = 5; g.lineCap = 'round'; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(18 + i * 13, 24 + rr(-3, 3)); g.lineTo(16 + i * 13, 74 + rr(-4, 4)); g.stroke(); } g.beginPath(); g.moveTo(8, 66); g.lineTo(70, 32); g.stroke(); }],
    world: [256, 128, (g: C2) => { g.fillStyle = '#5d7f86'; g.fillRect(0, 0, 256, 128); for (const [x, y, q, c] of [[50, 45, 26, '#a58f57'], [70, 85, 17, '#8d9355'], [132, 40, 20, '#a5764c'], [140, 74, 23, '#ab9250'], [192, 44, 32, '#7f9157'], [216, 92, 13, '#a5693f']] as const) { g.fillStyle = c; g.beginPath(); for (let a = 0; a < 6.3; a += 0.35) g.lineTo(x + Math.cos(a) * q * rr(0.7, 1.25), y + Math.sin(a) * q * rr(0.6, 1)); g.fill(); g.strokeStyle = 'rgba(40,30,20,.5)'; g.lineWidth = 1; g.stroke(); } g.strokeStyle = 'rgba(240,235,220,.35)'; g.lineWidth = 0.8; for (let i = 0; i < 256; i += 21) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke(); } for (let i = 16; i < 128; i += 21) { g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); } }],
    plan: [200, 150, (g: C2) => { paper(g, 200, 150, '#e6e2d4'); txt(g, 'IN CASE OF FIRE, ANSWER', 100, 13, 11, SLAB, '#8a1d1d'); g.strokeStyle = '#333'; g.lineWidth = 2.4; for (const [x, y, w, h] of [[20, 28, 45, 45], [65, 28, 18, 105], [83, 28, 55, 42], [138, 28, 34, 42], [83, 82, 68, 50], [151, 70, 21, 62], [83, 70, 68, 12]]) g.strokeRect(x, y, w, h); g.fillStyle = '#b3261c'; g.beginPath(); g.arc(42, 50, 4, 0, 7); g.fill(); g.strokeStyle = '#b3261c'; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(48, 50); g.lineTo(74, 50); g.lineTo(74, 128); g.lineTo(48, 128); g.stroke(); g.setLineDash([]); }],
    hole: [128, 128, (g: C2) => { g.clearRect(0, 0, 128, 128); g.fillStyle = '#060606'; g.beginPath(); for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283, q = Math.min(62 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), 62 * 1.3) * rr(0.86, 1); g.lineTo(64 + Math.cos(a) * q, 64 + Math.sin(a) * q); } g.closePath(); g.fill(); g.strokeStyle = '#a39d8c'; g.lineWidth = 4; g.stroke(); g.fillStyle = '#17140f'; for (const x of [30, 78]) g.fillRect(x, 12, 9, 104); }],
    wire: [64, 160, (g: C2) => { const q = g.createLinearGradient(0, 0, 64, 160); q.addColorStop(0, '#1b2428'); q.addColorStop(0.4, '#0b1114'); q.addColorStop(1, '#161c1e'); g.fillStyle = q; g.fillRect(0, 0, 64, 160); g.strokeStyle = 'rgba(150,158,150,.55)'; g.lineWidth = 0.9; for (let i = -10; i < 24; i++) { g.beginPath(); g.moveTo(-10, i * 10); g.lineTo(80, i * 10 + 90); g.moveTo(-10, i * 10); g.lineTo(80, i * 10 - 90); g.stroke(); } stains(g, 64, 160, 3, '#8a8a7a', 0.25, 10, 40); }],
    
  } satisfies Record<string, readonly [number, number, (g: C2) => void]>;
};
export interface Atlas { tex: THREE.CanvasTexture; uv(n: AtlasName): UV }
export function makeAtlas(q: Quality): Atlas {
  const N = 2048, k = q === 'low' ? 0.5 : q === 'high' ? 2 : 1, c = canvas(N * k, N * k), g = c.getContext('2d')!; g.scale(k, k); seed = 11;
  const map = new Map<string, UV>(); let x = 4, y = 4, row = 0;
  for (const [name, [w, h, f]] of Object.entries(atlasSpec()).sort((a, b) => b[1][1] - a[1][1])) {
    if (x + w + 4 > N) { x = 4; y += row + 8; row = 0; }
    if (y + h > N) throw new Error('atlas full at ' + name);
    g.save(); g.translate(x, y); g.beginPath(); g.rect(-2, -2, w + 4, h + 4); g.clip(); (f as (g: C2) => void)(g); g.restore();
    map.set(name, [(x + 0.7) / N, 1 - (y + h - 0.7) / N, (x + w - 0.7) / N, 1 - (y + 0.7) / N]); x += w + 8; row = Math.max(row, h);
  }
  const tex = finish(c, false);
  return { tex, uv: n => map.get(n)! };
}

/** The blackboard, 7.4 m by 1.66 m: old lessons that never quite wiped off. */
export function chalkboard(q: Quality): THREE.CanvasTexture {
  const W = 1024, H = 230, k = q === 'high' ? 3 : q === 'low' ? 1 : 2, c = canvas(W * k, H * k), g = c.getContext('2d')!; g.scale(k, k); seed = 29; g.lineCap = g.lineJoin = 'round';
  g.fillStyle = '#22332c'; g.fillRect(0, 0, W, H); stains(g, W, H, 9, '#0e1613', 0.5, 40, 160);
  const chalk = (s: string, x: number, y: number, size: number, a: number, col = '#e9e6da') => { g.globalAlpha = a; txt(g, s, x, y, size, HAND, col, 'left'); g.globalAlpha = 1; };
  // what was there before
  for (const [s, x, y, z] of [['roll call', 380, 52, 64], ['she is not', 560, 176, 46], ['x = 104', 250, 190, 50], ['here here here here', 330, 118, 40], ['Ms. Vale', 850, 190, 44]] as const) { g.filter = `blur(${1.6 * k}px)`; chalk(s, x, y, z, 0.13); g.filter = 'none'; }
  // wide eraser arcs
  for (let i = 0; i < 70; i++) { const x = R() * W, y = rr(10, H - 10), r = rr(60, 190), a = rr(-0.6, 0.4); for (let n = 0; n < 6; n++) { g.globalAlpha = rr(0.01, 0.035); g.strokeStyle = R() < 0.75 ? '#dfe2d6' : '#101a16'; g.lineWidth = rr(3, 13); g.beginPath(); g.arc(x, y + r + n * 6, r, a - 1.6, a - 0.7); g.stroke(); } }
  g.globalAlpha = 1; const d = g.createLinearGradient(0, H * 0.72, 0, H); d.addColorStop(0, 'rgba(225,228,216,0)'); d.addColorStop(1, 'rgba(225,228,216,.2)'); g.fillStyle = d; g.fillRect(0, H * 0.72, W, H * 0.28);
  chalk('DETENTION', 28, 38, 42, 0.92); g.globalAlpha = 0.8; g.strokeStyle = '#e9e6da'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(28, 60); g.quadraticCurveTo(120, 56, 214, 61); g.stroke();
  chalk('I will answer when I am called', 28, 82, 24, 0.75); chalk('I will answer when I am called', 30, 110, 24, 0.72); chalk('I will answer when I am', 27, 139, 24, 0.7); chalk('it will answer when', 32, 168, 24, 0.66); chalk('it will', 30, 196, 24, 0.45);
  // seating plan: four desks, one name rubbed away
  g.globalAlpha = 0.72; g.lineWidth = 2; for (let i = 0; i < 6; i++) { const x = 480 + (i % 3) * 74, y = 58 + (i > 2 ? 62 : 0); g.strokeRect(x + rr(-2, 2), y + rr(-2, 2), 54, 38); } chalk('Kit', 490, 78, 22, 0.8); chalk('June', 560, 78, 22, 0.8); chalk('Sam', 638, 78, 22, 0.8); chalk('Sam', 490, 140, 22, 0.3); chalk('window', 408, 110, 18, 0.5);
  for (let i = 0; i < 700; i++) { g.globalAlpha = rr(0.04, 0.22); g.fillStyle = '#e9e6da'; g.fillRect(R() * W, H - R() * R() * H, rr(0.4, 1.4), rr(0.4, 1.4)); }
  g.globalAlpha = 1; return finish(c, false);
}
/** A small canvas redrawn on demand. */
export class LiveCanvas {
  c: HTMLCanvasElement; g: C2; tex: THREE.CanvasTexture; private last = ''; private w: number; private h: number;
  constructor(w: number, h: number, private paint: (g: C2, w: number, h: number, key: string) => void, k = 2) { this.c = canvas(w * k, h * k); this.w = w; this.h = h; this.g = this.c.getContext('2d')!; this.g.scale(k, k); this.tex = finish(this.c, false); }
  draw(key: string) { if (key === this.last) return; this.last = key; this.paint(this.g, this.w, this.h, key); this.tex.needsUpdate = true; }
  redraw() { const k = this.last; this.last = ''; this.draw(k); }
}
/** key: "<checks>|<typed text of the fourth row>|<fourth checked>" */
export const sheet = () => new LiveCanvas(512, 340, (g, w, h, key) => {
  const [n, typed, four] = key.split('|');
  g.fillStyle = '#f3eccf'; g.fillRect(0, 0, w, h); g.fillStyle = '#d9cfa8'; g.fillRect(0, 0, w, 58);
  txt(g, 'ATTENDANCE', 20, 31, 32, SLAB, '#2a2620', 'left'); txt(g, 'Room 104', w - 20, 31, 21, TYPE, '#2a2620', 'right');
  ['Kit Moreno', 'June Okafor', 'Sam', typed].forEach((s, i) => {
    const y = 96 + i * 62; g.fillStyle = '#b3a988'; g.fillRect(16, y + 29, w - 32, 2); g.strokeStyle = '#2a2620'; g.lineWidth = 3; if (i < 3 || typed) g.strokeRect(24, y - 15, 30, 30);
    txt(g, s, 76, y + 2, 34, TYPE, i === 3 ? '#0a5c96' : '#2a2620', 'left');
    if (i < 3 ? i < +n : four === '1') { g.strokeStyle = i === 3 ? '#0a7fd0' : '#a02a1c'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(28, y); g.lineTo(38, y + 11); g.lineTo(62, y - 22); g.stroke(); }
  });
});
/** key: broken count or 'blank' */
export const scoreboard = () => new LiveCanvas(640, 230, (g, w, h, key) => {
  g.fillStyle = '#120f0d'; g.fillRect(0, 0, w, h); g.strokeStyle = '#6b1717'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14);
  txt(g, 'ABSENT', w / 2, 58, 52, SLAB, '#f5e6c0'); const on = key !== 'done';
  txt(g, key === 'done' ? 'DISMISSED' : `${key} / 3`, w / 2, 150, key === 'done' ? 76 : 116, SLAB, on ? '#ff8a2a' : '#6fe07a');
  g.fillStyle = 'rgba(0,0,0,.4)'; for (let y = 0; y < h; y += 5) g.fillRect(0, y, w, 1.5);
});
export function glowTexture() { const c = canvas(64, 64), g = c.getContext('2d')!, q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(0.3, 'rgba(255,255,255,.45)'); q.addColorStop(1, 'transparent'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return finish(c, false); }
