/** Close-up surface detail for everything that is not the school: one texture array of tiling normals, tone and
 *  gloss (wool, skin, hair, leather, alien hide, shell...), picked per vertex, so a whole character stays one draw. */
import * as THREE from 'three';
import { LIT, actorMaterial, centroid, type LitParams } from './lit.ts';

export type Quality = 'low' | 'standard' | 'high';
/** Values index the layers below. */
export const SURF = { skin: 0, wool: 1, hair: 2, leather: 3, cotton: 4, alien: 5, metal: 6, shell: 7, knit: 8, denim: 9, gloss: 10, matte: 11 } as const;
//                 roughness, metalness, bump, tone        rim multiplier (fuzz, thin skin, wet edge)
const LOOK: [number, number, number, number, number, number, number][] = [
  [0.55, 0, 0.16, 0.10, 0.9, 0.34, 0.22], // skin
  [0.95, 0, 1.00, 0.42, 1.1, 1.0, 0.85], // wool
  [0.42, 0, 0.90, 0.55, 0.5, 0.45, 0.4], // hair
  [0.40, 0, 0.80, 0.30, 0.2, 0.2, 0.2], // leather
  [0.88, 0, 0.55, 0.16, 0.5, 0.5, 0.5], // cotton
  [0.24, 0, 1.00, 0.55, 0.5, 0.75, 1.9], // alien
  [0.34, 0.9, 0.35, 0.18, 0, 0, 0], // metal
  [0.27, 0.0, 0.55, 0.4, 0.3, 0.45, 0.65], // shell
  [0.92, 0, 1.00, 0.35, 0.8, 0.8, 0.8], // knit
  [0.90, 0, 0.70, 0.35, 0.3, 0.3, 0.35], // denim
  [0.07, 0, 0.00, 0.00, 0.2, 0.2, 0.2], // gloss
  [0.80, 0, 0.10, 0.12, 0.2, 0.2, 0.2] // matte
];

// ---------- tiling noise
const R = new Float32Array(4096); { let s = 1234567; for (let i = 0; i < R.length; i++) { s = (s * 16807) % 2147483647; R[i] = s / 2147483647; } }
const rnd = (x: number, y: number, s: number) => R[(x * 71 + y * 547 + s * 1031) & 4095];
function vn(x: number, y: number, px: number, py: number, s: number) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((iy % py) + py) % py, y1 = (y0 + 1) % py;
  const a = rnd(x0, y0, s), b = rnd(x1, y0, s), c = rnd(x0, y1, s), d = rnd(x1, y1, s);
  return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
}
const fbm = (u: number, v: number, f: number, oct: number, s: number) => { let a = 0, k = 0.5, n = 0; for (let i = 0; i < oct; i++) { a += vn(u * f, v * f, f, f, s + i) * k; n += k; k *= 0.5; f *= 2; } return a / n; };
let F1 = 0, F2 = 0;
const QX = new Float64Array(9), QY = new Float64Array(9); let last = -1; // the nine nearest points only change when the scan enters a new cell
function cells(u: number, v: number, n: number, s: number) {
  const x = u * n, y = v * n, ix = Math.floor(x), iy = Math.floor(y), key = ((s * 64 + n) * 64 + iy + 8) * 64 + ix + 8; let a = 9, b = 9;
  if (key !== last) { last = key; for (let j = -1, q = 0; j <= 1; j++) for (let i = -1; i <= 1; i++, q++) { const cx = ((ix + i) % n + n) % n, cy = ((iy + j) % n + n) % n; QX[q] = ix + i + rnd(cx, cy, s); QY[q] = iy + j + rnd(cx, cy, s + 7); } }
  for (let q = 0; q < 9; q++) { const dx = QX[q] - x, dy = QY[q] - y, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; } else if (d < b) b = d; }
  F1 = Math.sqrt(a); F2 = Math.sqrt(b);
}
const TAU = Math.PI * 2, tri = (x: number) => Math.abs((x - Math.floor(x)) * 2 - 1), cl = (x: number) => x < 0 ? 0 : x > 1 ? 1 : x;
let tone = 0.5, wet = 0.5;
/** Height at (u, v); also sets tone (albedo) and wet (gloss). */
const LAYERS: ((u: number, v: number) => number)[] = [
  (u, v) => { cells(u, v, 22, 3); tone = 0.35 + 0.3 * fbm(u, v, 5, 2, 9); wet = 0.4 + F1 * 0.35; return cl(F2 - F1) * 0.7 + fbm(u, v, 30, 2, 2) * 0.4; },
  (u, v) => { const c = Math.floor(u * 10), d = c % 2 ? 1 : -1, w = 0.5 + 0.5 * Math.sin(TAU * (v * 26 + d * u * 26)), f = fbm(u, v, 40, 2, 5); tone = 0.22 + 0.36 * w + 0.35 * f; wet = 0.5; return w * 0.5 + f * 0.75 - (tri(u * 10) > 0.93 ? 0.35 : 0); },
  (u, v) => { const a = vn(u * 44, v * 3, 44, 3, 1), b = vn(u * 92, v * 4, 92, 4, 2), c = vn(u * 14, v * 2, 14, 2, 3); tone = 0.1 + 0.35 * a + 0.25 * b + 0.35 * c; wet = 0.25 + 0.5 * b; return a * 0.55 + b * 0.4 + c * 0.7; },
  (u, v) => { cells(u + 0.02 * vn(u * 9, v * 9, 9, 9, 3), v, 16, 4); const e = cl((F2 - F1) * 3), w = fbm(u, v, 5, 3, 8); tone = 0.25 + 0.3 * e + 0.3 * w; wet = 0.3 + 0.55 * w; return e * 0.6 + w * 0.3; },
  (u, v) => { const a = Math.sin(TAU * u * 30) * Math.sin(TAU * v * 30), f = fbm(u, v, 6, 3, 6); tone = 0.3 + 0.12 * a + 0.4 * f; wet = 0.5; return a * 0.35 + f * 0.6; },
  (u, v) => {
    const wx = u + 0.1 * (fbm(u, v, 4, 2, 21) - 0.5), wy = v + 0.1 * (fbm(u, v, 4, 2, 33) - 0.5);
    const r1 = 1 - Math.abs(2 * vn(wx * 5, wy * 4, 5, 4, 11) - 1), r2 = 1 - Math.abs(2 * vn(wx * 11, wy * 9, 11, 9, 14) - 1), vein = Math.pow(r1, 14) + 0.55 * Math.pow(r2, 12);
    cells(u, v, 26, 5); const p = cl((F2 - F1) * 2.2), m = fbm(u, v, 3, 3, 17); tone = 0.3 + 0.5 * m - 0.42 * cl(vein); wet = 0.2 + 0.5 * m + 0.2 * (1 - p); return cl(vein) * 0.55 + p * 0.3 + m * 0.6;
  },
  (u, v) => { const a = vn(u * 3, v * 128, 3, 128, 6), s = Math.pow(vn(u * 6, v * 60, 6, 60, 8), 8); tone = 0.35 + 0.3 * a; wet = 0.35 + 0.35 * a + 0.4 * s; return a * 0.5; },
  (u, v) => { const w = fbm(u, v, 3, 3, 4), g = 0.5 + 0.5 * Math.sin(TAU * (v * 9 + w * 2.2)); cells(u, v, 30, 6); const pore = cl(1 - F1 * 3.2); tone = 0.2 + 0.3 * g + 0.35 * w - 0.14 * pore; wet = 0.35 + 0.4 * w - 0.2 * pore; return g * 0.3 + w * 0.35 - pore * 0.16; },
  (u, v) => { const rib = tri(u * 9), st = tri(v * 26 + rib * 0.9), f = fbm(u, v, 48, 1, 4); tone = 0.15 + 0.35 * rib + 0.2 * st + 0.2 * f; wet = 0.5; return rib * 0.8 + st * 0.35 + f * 0.3; },
  (u, v) => { const w = 0.5 + 0.5 * Math.sin(TAU * (u * 32 + v * 32)), s = vn(u * 64, v * 16, 64, 16, 5), f = fbm(u, v, 4, 3, 12); tone = 0.12 + 0.2 * w + 0.25 * s + 0.4 * f; wet = 0.5; return w * 0.45 + s * 0.3 + f * 0.4; },
  () => { tone = wet = 0.5; return 0; },
  (u, v) => { const f = fbm(u, v, 8, 3, 3); tone = f; wet = f; return f; }
];
const cache = new Map<number, THREE.DataArrayTexture>();
function detailArray(n: number): THREE.DataArrayTexture {
  let t = cache.get(n); if (t) return t;
  const L = LAYERS.length, d = new Uint8Array(n * n * 4 * L), h = new Float32Array(n * n);
  for (let l = 0; l < L; l++) {
    const base = l * n * n * 4, f = LAYERS[l];
    for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) { h[i] = f(x / n, y / n); d[base + i * 4 + 2] = cl(tone) * 255; d[base + i * 4 + 3] = cl(wet) * 255; }
    const k = n / 256 * 1.9;
    for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
      const dx = h[y * n + (x + n - 1) % n] - h[y * n + (x + 1) % n], dy = h[((y + n - 1) % n) * n + x] - h[((y + 1) % n) * n + x];
      d[base + i * 4] = cl(0.5 + dx * k * 0.5) * 255; d[base + i * 4 + 1] = cl(0.5 + dy * k * 0.5) * 255;
    }
  }
  t = new THREE.DataArrayTexture(d, n, n, L); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  cache.set(n, t); return t;
}

const FADE = /* glsl */`
        if (uGone > 0. && (sLayer == 0 || sLayer == 2 || sLayer == 5)) {
          vec3 q = vBind * 9.; float w = .5 + .25 * (sin(q.x * 1.7 + 2. * sin(q.y * 1.3)) * sin(q.y * 1.9 + q.z) + sin(q.z * 2.3 + q.x)) + (sTex.a - .5) * .5 + (sTex.z - .5) * .4, g = uGone * 1.5 - .2;
          if (w < g) discard; totalEmissiveRadiance += vec3(.5, 1.5, 3.2) * smoothstep(.09, .0, w - g);
        }`;
/** An actor material that also understands the `duv` and `surf` vertex attributes written by RigBuilder. */
export function detailMaterial(p: LitParams = {}, quality: Quality = 'high', fades = false): THREE.MeshStandardMaterial {
  const m = actorMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1, metalness: 0, ...p }), before = m.onBeforeCompile, key = m.customProgramCacheKey;
  const uDetail = { value: detailArray(quality === 'low' ? 128 : 192) }, uSurf = { value: LOOK.map(l => new THREE.Vector4(l[0], l[1], l[2], l[3])) }, uRim = { value: LOOK.map(l => new THREE.Vector3(l[4], l[5], l[6])) };
  const uGone = { value: 0 }; if (fades) m.userData.uGone = uGone; // 0..1: skin, hair and hide burn away, cloth stays
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r); Object.assign(s.uniforms, { uDetail, uSurf, uRim, uGone });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 duv; attribute float surf; varying vec2 vDuv; varying float vSurf; varying vec3 vBind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDuv = duv; vSurf = surf; vBind = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform mediump sampler2DArray uDetail; uniform vec4 uSurf[${LOOK.length}]; uniform vec3 uRim[${LOOK.length}]; varying vec2 vDuv; varying float vSurf; varying vec3 vBind; uniform float uGone;`)
      .replace('#include <lights_physical_fragment>', `
        int sLayer = int(vSurf + .5); vec4 sLook = uSurf[sLayer], sTex = texture(uDetail, vec3(vDuv, float(sLayer)));
        { vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 t0 = dFdx(vDuv), t1 = dFdy(vDuv);
          vec3 a = cross(q1, normal), b = cross(normal, q0), T = a * t0.x + b * t1.x, B = a * t0.y + b * t1.y; float dd = max(dot(T, T), dot(B, B)); float k = dd == 0. ? 0. : inversesqrt(dd) * sLook.z * 2.;
          normal = normalize(normal + T * (sTex.x * 2. - 1.) * k + B * (sTex.y * 2. - 1.) * k); }
        roughnessFactor = clamp(sLook.x * (1.45 - sTex.a * .9), .05, 1.); metalnessFactor = sLook.y;
        diffuseColor.rgb *= 1. + (sTex.z - .5) * 2. * sLook.w;
${fades ? FADE : ''}
        #include <lights_physical_fragment>`)
      .replace('#include <aomap_fragment>', `
        { float e = pow(1. - clamp(abs(dot(normal, normalize(vViewPosition))), 0., 1.), 3.); vec3 g = 1. + uRim[int(vSurf + .5)] * e; reflectedLight.indirectDiffuse *= g; reflectedLight.directDiffuse *= g; }
        #include <aomap_fragment>`);
    if (LIT.level > 0) centroid(s);
  };
  m.customProgramCacheKey = () => key.call(m) + (fades ? '+detail+fade' : '+detail');
  return m;
}
