/** Short-lived effects. Everything is pooled at construction; reset() returns the pools to rest.
 *  Colours are linear and run past one where something burns, so bloom finds them; without post they simply clip to white. */
import * as THREE from 'three';
import { T } from '../content/tuning.ts';
import type { AnchorId, EventBody, State, Vec3 } from '../game/types.ts';
import { ANCHORS } from '../game/types.ts';
import { anchorPos, solidsFor } from '../world/level.ts';
import { softDot } from './characters.ts';
import type { Quality } from './detail.ts';
import { clamp01, mix, smooth } from './rig.ts';

const N_SPARK = 110, N_SHARD = 70, N_MARK = 10, STRIPS = 14, PTS = 15, TAU = Math.PI * 2;
const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), sc = new THREE.Vector3(), m4 = new THREE.Matrix4(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), Z = new THREE.Vector3(0, 0, 1), eu = new THREE.Euler(), cc = new THREE.Color();
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const HASH = /* glsl */`float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + vec2(1., 1.)), f.x), f.y); }`;
/** Straight pass-through vertex shader with uv. */
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
/** Premultiplied output: alpha 0 adds light, alpha 1 covers what is behind. One material can do both. */
const PRE = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation } as const;

/** Position, velocity, age and life for a set of instanced bits. */
class Bits {
  p: Float32Array; u: Float32Array; age: Float32Array; life: Float32Array; next = 0;
  constructor(readonly mesh: THREE.InstancedMesh, readonly n: number, readonly size: number, readonly gravity: number, readonly stretch: boolean) {
    this.p = new Float32Array(n * 3); this.u = new Float32Array(n * 3); this.age = new Float32Array(n).fill(9); this.life = new Float32Array(n).fill(1); mesh.frustumCulled = false; if (stretch) for (let i = 0; i < n; i++) mesh.setColorAt(i, cc.setRGB(1, 1, 1)); this.reset();
  }
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number) { const i = this.next, j = i * 3; this.next = (i + 1) % this.n; this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z; this.u[j] = vx; this.u[j + 1] = vy; this.u[j + 2] = vz; this.age[i] = 0; this.life[i] = life; this.mesh.visible = true; }
  reset() { this.age.fill(9); for (let i = 0; i < this.n; i++) this.mesh.setMatrixAt(i, ZERO); this.mesh.instanceMatrix.needsUpdate = true; this.mesh.visible = false; }
  update(dt: number) {
    if (!this.mesh.visible) return; let any = false; const drag = Math.exp(-(this.stretch ? 1.6 : 0.5) * dt);
    for (let i = 0; i < this.n; i++) {
      const a = this.age[i] += dt, L = this.life[i], j = i * 3; if (a >= L) { this.mesh.setMatrixAt(i, ZERO); continue; } any = true;
      this.u[j + 1] -= this.gravity * dt; for (let k = 0; k < 3; k++) { this.u[j + k] *= drag; this.p[j + k] += this.u[j + k] * dt; }
      if (this.p[j + 1] < 0.02 && this.gravity > 0) { this.p[j + 1] = 0.02; this.u[j + 1] *= -0.34; this.u[j] *= 0.6; this.u[j + 2] *= 0.6; }
      v.set(this.p[j], this.p[j + 1], this.p[j + 2]); const t = a / L, f = 1 - smooth(0.6, 1, t);
      if (this.stretch) { w.set(this.u[j], this.u[j + 1], this.u[j + 2]); const l = w.length(); q.setFromUnitVectors(Z, l > 1e-3 ? w.divideScalar(l) : Z); sc.set(this.size * f, this.size * f, this.size * f + Math.min(0.2, l * 0.03) * f); this.mesh.setColorAt(i, cc.setRGB(mix(2.6, 0.5, t), mix(3.2, 0.7, t), mix(4, 1.6, t))); } // white hot, then blue, then gone
      else { q.setFromEuler(eu.set(a * (3 + i % 7) + i, a * 5 + i * 2, i)); sc.set(1, 0.45 + (i % 3) * 0.2, 0.7).multiplyScalar(this.size * f * (0.4 + (i % 5) * 0.24)); }
      this.mesh.setMatrixAt(i, m4.compose(v, q, sc));
    }
    this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; if (!any) this.mesh.visible = false;
  }
}

/** Camera-facing ribbons for lightning: STRIPS paths of PTS points, one draw. */
class Ribbons {
  readonly mesh: THREE.Mesh; readonly path = new Float32Array(STRIPS * PTS * 3); readonly width = new Float32Array(STRIPS); private pos: THREE.BufferAttribute; private side: THREE.BufferAttribute;
  constructor(mat: THREE.Material) {
    const g = new THREE.BufferGeometry(), id: number[] = []; this.pos = new THREE.BufferAttribute(new Float32Array(STRIPS * PTS * 6), 3).setUsage(THREE.DynamicDrawUsage); this.side = new THREE.BufferAttribute(new Float32Array(STRIPS * PTS * 4), 2);
    for (let s = 0; s < STRIPS; s++) for (let i = 0; i < PTS; i++) { const a = (s * PTS + i) * 2; this.side.setXY(a, -1, i / (PTS - 1)); this.side.setXY(a + 1, 1, i / (PTS - 1)); if (i < PTS - 1) id.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', this.pos); g.setAttribute('uv', this.side); g.setIndex(id); this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false;
  }
  /** A jagged path between two points, `rough` metres off the straight line at its middle. */
  bolt(s: number, a: THREE.Vector3, b: THREE.Vector3, rough: number, width: number, r: () => number) { let ox = 0, oy = 0, oz = 0; this.width[s] = width; for (let i = 0; i < PTS; i++) { const t = i / (PTS - 1), e = Math.sin(t * Math.PI), j = (s * PTS + i) * 3; ox = ox * 0.55 + (r() - 0.5) * rough; oy = oy * 0.55 + (r() - 0.5) * rough; oz = oz * 0.55 + (r() - 0.5) * rough; this.path[j] = mix(a.x, b.x, t) + ox * e * 1.6; this.path[j + 1] = mix(a.y, b.y, t) + oy * e * 1.6; this.path[j + 2] = mix(a.z, b.z, t) + oz * e * 1.6; } }
  hide(s: number) { this.width[s] = 0; }
  face(eye: THREE.Vector3) {
    const P = this.path, o = this.pos.array as Float32Array;
    for (let s = 0; s < STRIPS; s++) for (let i = 0; i < PTS; i++) {
      const j = (s * PTS + i) * 3, a = (s * PTS + Math.max(0, i - 1)) * 3, b = (s * PTS + Math.min(PTS - 1, i + 1)) * 3, k = (s * PTS + i) * 6, W = this.width[s];
      v.set(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]); w.set(P[j] - eye.x, P[j + 1] - eye.y, P[j + 2] - eye.z); v.cross(w); const l = v.length(); v.multiplyScalar(l > 1e-6 ? W / l : 0);
      o[k] = P[j] - v.x; o[k + 1] = P[j + 1] - v.y; o[k + 2] = P[j + 2] - v.z; o[k + 3] = P[j] + v.x; o[k + 4] = P[j + 1] + v.y; o[k + 5] = P[j + 2] + v.z;
    }
    this.pos.needsUpdate = true;
  }
}

function echoSymbol(): THREE.Texture { // three arcs leaving a dot: "say it back to me"
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 9; g.lineCap = 'round';
  g.beginPath(); g.arc(28, 64, 10, 0, 7); g.fill(); for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(28, 64, 32 + i * 23, -0.62, 0.62); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Specks that live entirely on the graphics card: `kind` 0 = motes lifting off an echo, 1 = ash leaving an empty coat. */
function motes(n: number, kind: 0 | 1): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const g = new THREE.BufferGeometry(), s = new Float32Array(n * 4); let k = 77 + kind; for (let i = 0; i < s.length; i++) { k = (k * 16807) % 2147483647; s[i] = k / 2147483647; } g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(s, 4));
  const m = new THREE.ShaderMaterial({ ...PRE, uniforms: { uT: { value: 0 }, uAt: { value: new THREE.Vector3() }, uN: { value: new THREE.Vector3(0, 0, 1) }, uFade: { value: 1 }, uPx: { value: 900 } },
    vertexShader: `attribute vec4 seed; uniform float uT, uFade, uPx; uniform vec3 uAt, uN; varying vec4 vC; varying float vS; void main(){ vec3 p; float a, z;
      ${kind === 0 ? `float L = 1.1 + seed.w * .9, t = mod(uT + seed.z * L, L) / L; float born = step(seed.z * -L + L * .0, uT); vec3 X = normalize(abs(uN.y) > .5 ? vec3(1., 0., 0.) : cross(vec3(0., 1., 0.), uN)), U = cross(uN, X); float an = seed.x * 6.283 + t * (seed.y - .5) * 2.4, r = .05 + .44 * sqrt(seed.y) * (.35 + .65 * t);
      p = uAt + (X * cos(an) + U * sin(an)) * r + uN * (.02 + t * (.2 + .45 * seed.w)) + vec3(0., .12 * t * t, 0.); a = sin(t * 3.1416) * uFade * smoothstep(0., .25, uT); z = .006 + .009 * seed.x; vC = vec4(vec3(.5, 1.5, 2.3) * a * (.5 + seed.w), a * .1);`
    : `float D = seed.w * 1.7, t = max(0., uT - D), L = 2.8 + 3.2 * seed.x, k = t / L; float h = seed.y, w0 = mix(.3, .12, h); vec3 o = vec3((seed.x - .5) * 2. * w0, .1 + h * 1.9 * (1. - .75 * smoothstep(0., 2.4, D)), (seed.z - .5) * 2. * w0);
      p = uAt + o + vec3(sin(t * 1.1 + seed.x * 40.) * .16 * k + (seed.z - .5) * 1.1 * k, .1 * t + .85 * k * k * seed.w + .05 * sin(t * 2.3 + seed.y * 30.), cos(t * .9 + seed.z * 40.) * .16 * k + (seed.x - .5) * 1.1 * k); a = step(D, uT) * smoothstep(0., .06, k) * (1. - smoothstep(.55, 1., k)) * uFade; z = .012 + .02 * seed.z * seed.z; float hot = exp(-t * 2.6) * 1.6; vC = vec4(vec3(.055, .05, .058) * a + vec3(.35, 1.2, 2.6) * hot * a, a * .85 * (1. - min(1., hot)));`}
      vS = seed.x * 6.283 + uT * (seed.y - .5) * 5.; vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = min(64., z * uPx / max(.15, -mv.z)); if (a <= 0.) gl_Position = vec4(2., 2., 2., 1.); }`,
    fragmentShader: `varying vec4 vC; varying float vS; void main(){ vec2 p = gl_PointCoord * 2. - 1.; ${kind === 0 ? 'float d = max(0., 1. - dot(p, p)); d *= d;' : 'float c = cos(vS), s = sin(vS); p = mat2(c, -s, s, c) * p; float d = 1. - smoothstep(.45, .7, max(abs(p.x) * 1.1 + abs(p.y) * .3, abs(p.y) * (1.2 + .8 * sin(vS * 3.)) - p.x * .2));'} if (d < .01) discard; gl_FragColor = vC * d;${OUT}}` });
  const o = new THREE.Points(g, m); o.frustumCulled = false; return o;
}

export class Fx {
  readonly group = new THREE.Group(); readonly light = new THREE.PointLight(0x66ccff, 0, 9, 1.7);
  private ripple: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private spot: THREE.Mesh; private rise: ReturnType<typeof motes>; private ash: ReturnType<typeof motes>; private ashT = -1; private decoyT = -1; private decoy = new THREE.Vector3(); private n = new THREE.Vector3(0, 0, 1); private lo = new THREE.Vector3(); private hi = new THREE.Vector3(); private open = false; // bleachers and mats are only boxes to a bullet: no mark hangs on them
 
  private beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private beamT = 9; private from = new THREE.Vector3(); private to = new THREE.Vector3();
  private burstBall: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private burstT = 9; private burstAt = new THREE.Vector3(); private wave: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private waveT = 9;
  private marks: THREE.InstancedMesh; private born: THREE.InstancedBufferAttribute; private markI = 0; private markMat: THREE.ShaderMaterial; private clock = 0;
  private flash: THREE.Sprite; private flashT = 9; private flashMax = 1; private symbol: THREE.Sprite; private symbolT = 9;
  private sparks: Bits; private shards: Bits; private dust: Bits; private rib: Ribbons; private ribMat: THREE.ShaderMaterial; private arcT = 9; private arcAt = new THREE.Vector3(); private arcTick = 0; private lightT = 0; private seed = 1; private eye = new THREE.Vector3();
  constructor(quality: Quality = 'high') {
    const add = <O extends THREE.Object3D>(o: O) => { o.visible = false; this.group.add(o); return o; }, many = quality === 'high' ? 1 : quality === 'standard' ? 0.7 : 0.4;
    // the echo: the surface seems to turn to water around the place it speaks from
    this.ripple = add(new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.ShaderMaterial({ ...PRE, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { uT: { value: 0 }, uFade: { value: 1 }, uLo: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() } }, vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform vec3 uLo, uHi; uniform float uT, uFade; ${HASH}
      void main(){ vec2 p = vUv * 2. - 1.; float r = length(p), a = atan(p.y, p.x), wob = .05 * (vn(vec2(cos(a), sin(a)) * 1.7 + uT * .5 + 9.) - .5) + .03 * (vn(p * 5. - uT * .8 + 20.) - .5), R = r + wob, front = uT * .95; vec3 e = min(vW - uLo, uHi - vW); float edge = min(e.x, min(e.y, e.z)); if (r > 1. || edge < 0.) discard;
        float env = smoothstep(front, front - .12, R) * smoothstep(1., .45, r) * smoothstep(.02, .1, r), ph = R * 34. - uT * 13., slope = cos(ph) * env, crest = pow(.5 + .5 * sin(ph), 7.) * env;
        vec2 d = p / max(r, 1e-3); float shade = dot(d, normalize(vec2(-.45, .9))) * slope; float beat = .7 + .3 * sin(uT * 21.) * step(0., sin(uT * 5.));
        float lead = exp(-pow((R - front) * 16., 2.)) * step(front, 1.) * (1. - r);
        vec3 light = vec3(.2, .68, 1.05) * (max(0., shade) * .32 + crest * .42 * beat + lead * 1.2) + vec3(.3, 1., 1.6) * exp(-r * 13.) * (.7 + .5 * beat);
        float dark = max(0., -shade) * .5 + env * .1; gl_FragColor = vec4(light, dark) * uFade * smoothstep(0., .03, edge);${OUT}}` })));
    this.spot = add(new THREE.Mesh(new THREE.SphereGeometry(0.036, 20, 14).scale(1, 1, 0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.7, 1.9, 2.8) }))); this.rise = add(motes(Math.round(150 * many), 0)); this.ash = add(motes(Math.round(900 * many), 1));
    // the pulse: a hard white core, a torn blue sheath
    const bg = new THREE.PlaneGeometry(2, 1, 1, 24); this.beam = add(new THREE.Mesh(bg, new THREE.ShaderMaterial({ ...PRE, uniforms: { uT: { value: 0 }, uLen: { value: 1 } }, vertexShader: VERT, fragmentShader: `varying vec2 vUv; uniform float uT, uLen; ${HASH}
      void main(){ float x = abs(vUv.x * 2. - 1.), l = vUv.y * uLen, tail = smoothstep(uT * 1.6 - .35, uT * 1.6 + .05, vUv.y); float n = vn(vec2(l * 9. - uT * 60., vUv.x * 3.)) * .6 + vn(vec2(l * 23. + uT * 40., vUv.x * 7.)) * .4; float k = 1. - uT;
        float core = exp(-pow(x * (9. + 14. * uT), 2.)), sheath = exp(-x * 4.2) * smoothstep(.25, .8, n + .25 * k), ends = smoothstep(0., .02, vUv.y) ;
        gl_FragColor = vec4((vec3(2.6, 3.4, 4.2) * core * k * k + vec3(.25, .95, 2.2) * sheath * k * 1.5) * tail * ends, 0.);${OUT}}` }))); this.beam.frustumCulled = false; this.beam.matrixAutoUpdate = false;
    // what an anchor lets go of: a thin shell of light and a ring along the wall
    this.burstBall = add(new THREE.Mesh(new THREE.IcosahedronGeometry(1, 5), new THREE.ShaderMaterial({ ...PRE, uniforms: { uT: { value: 0 } }, vertexShader: 'varying vec3 vN, vV, vP; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.); vV = -normalize(mv.xyz); gl_Position = projectionMatrix * mv; }', fragmentShader: `varying vec3 vN, vV, vP; uniform float uT; ${HASH}
      void main(){ float d = abs(dot(normalize(vN), normalize(vV))), f = pow(1. - d, 2.2) * smoothstep(0., .34, d), n = vn(vP.xy * 5. + uT * 3.) * vn(vP.zx * 4. - uT * 2.), k = (1. - uT) * (1. - uT); gl_FragColor = vec4((vec3(.22, .8, 1.9) * f * .75 + vec3(.4, 1., 1.6) * smoothstep(.35, .6, n) * .22) * k, 0.);${OUT}}` })));
    this.wave = add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...PRE, uniforms: { uT: { value: 0 } }, vertexShader: VERT, fragmentShader: `varying vec2 vUv; uniform float uT; void main(){ vec2 p = vUv * 2. - 1.; float r = length(p), k = 1. - uT; float ring = exp(-pow((r - .9 * sqrt(uT) - .05) * 22., 2.)), trail = smoothstep(.0, .9 * sqrt(uT) + .02, r) * step(r, .9 * sqrt(uT) + .05) * .16; gl_FragColor = vec4(vec3(.3, 1., 2.) * (ring * 1.1 + trail * .7) * k * k, 0.);${OUT}}` })));
    // scorches: cracks that glow, dull, and fade
    this.markMat = new THREE.ShaderMaterial({ ...PRE, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { uT: { value: 0 } }, vertexShader: 'attribute float born; varying vec2 vUv; varying float vA, vI; uniform float uT; void main(){ vUv = uv; vA = uT - born; vI = born; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: `varying vec2 vUv; varying float vA, vI; ${HASH}
      void main(){ vec2 p = vUv * 2. - 1.; float r = length(p), a = atan(p.y, p.x), s = fract(vI * 7.31) * 50., n = vn(p * 4. + s), n2 = vn(p * 13. + s); if (vA > 16.) discard;
        float ray = pow(abs(sin(a * 3.5 + s + n * 2.6 + r * 1.4)), 26.) * smoothstep(.95 * (.5 + .5 * n), .12, r), soot = smoothstep(.85, .1, r + (n - .5) * .5 + (n2 - .5) * .25), pit = smoothstep(.16, .08, r + (n2 - .5) * .1), fade = 1. - smoothstep(9., 16., vA);
        float hot = exp(-vA * 1.5), warm = exp(-vA * .55); gl_FragColor = vec4(vec3(.35, 1.2, 2.6) * (ray * warm * 1.5 + pit * hot * 2.4) , clamp(soot * .62 + ray * .4 + pit * .5, 0., .9)) * fade;${OUT}}` });
    const mg = new THREE.PlaneGeometry(0.44, 0.44); this.born = new THREE.InstancedBufferAttribute(new Float32Array(N_MARK).fill(-99), 1); mg.setAttribute('born', this.born); this.marks = add(new THREE.InstancedMesh(mg, this.markMat, N_MARK)); this.marks.frustumCulled = false;
    const spr = (map: THREE.Texture, c: THREE.ColorRepresentation, blend: THREE.Blending) => add(new THREE.Sprite(new THREE.SpriteMaterial({ map, color: c, transparent: true, blending: blend, depthWrite: false }))); this.flash = spr(softDot(), new THREE.Color(0.8, 1.6, 2.4), THREE.AdditiveBlending); this.symbol = spr(echoSymbol(), 0x9ff0ff, THREE.NormalBlending); this.symbol.renderOrder = 5; this.symbol.material.depthTest = false;
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => add(new THREE.InstancedMesh(g, m, n));
    this.sparks = new Bits(inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), N_SPARK), N_SPARK, 0.008, 5.5, true);
    this.shards = new Bits(inst(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x2c2630, roughness: 0.3, metalness: 0.2, flatShading: true, emissive: new THREE.Color(0.02, 0.1, 0.22) }), N_SHARD), N_SHARD, 0.07, 8.5, false);
    this.dust = new Bits(inst(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x8a8272, transparent: true, opacity: 0.3, depthWrite: false }), 24), 24, 0.02, 0.4, false);
    this.ribMat = new THREE.ShaderMaterial({ ...PRE, uniforms: { uK: { value: 1 } }, vertexShader: VERT, fragmentShader: `varying vec2 vUv; uniform float uK; void main(){ float x = abs(vUv.x), e = smoothstep(0., .12, vUv.y) * smoothstep(1., .8, vUv.y); gl_FragColor = vec4((vec3(2.4, 3.2, 4.) * exp(-x * x * 40.) + vec3(.2, .8, 2.) * exp(-x * 4.)) * e * uK, 0.);${OUT}}` });
    this.rib = new Ribbons(this.ribMat); add(this.rib.mesh); this.group.add(this.light);
  }
  /** Which face was hit: everything in the school is a box, so take the nearest side of the nearest one, and remember how far that side reaches. `v` holds the way back to the shooter. */
  private surface(at: Vec3, s: State) {
    this.n.set(0, 0, 0); this.open = false; if (at.y < 0.02) { this.n.y = 1; return; } let best = 0.06, side = -1;
    for (const b of solidsFor(new Set(s.facts))) {
      if (at.x < b.x0 - 0.06 || at.x > b.x1 + 0.06 || at.z < b.z0 - 0.06 || at.z > b.z1 + 0.06 || at.y < b.y0 - 0.06 || at.y > b.y1 + 0.06) continue;
      const d = [v.x < 0 ? at.x - b.x0 : 9, v.x > 0 ? b.x1 - at.x : 9, v.z < 0 ? at.z - b.z0 : 9, v.z > 0 ? b.z1 - at.z : 9, v.y > 0 ? b.y1 - at.y : 9, v.y < 0 ? at.y - b.y0 : 9]; for (let i = 0; i < 6; i++) if (Math.abs(d[i]) < best) { best = Math.abs(d[i]); side = i; this.lo.set(b.x0, b.y0, b.z0); this.hi.set(b.x1, b.y1, b.z1); this.open = b.tag.startsWith('cover:gym'); }
    }
    if (side < 0) this.n.y = -1; else if (side < 2) this.n.x = side ? 1 : -1; else if (side < 4) this.n.z = side > 2 ? 1 : -1; else this.n.y = side > 4 ? -1 : 1;
    const k = side < 2 ? 'x' : side < 4 ? 'z' : 'y'; this.lo[k] = -1e3; this.hi[k] = 1e3; if (side < 0) this.lo.y = -1e3;
  }
  private r = () => { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; };
  private burst(b: Bits, at: Vec3, n: number, speed: number, life: number, up = 0) { for (let i = 0; i < n; i++) { const a = this.r() * TAU, y = this.r() * 2 - 1, h = Math.sqrt(1 - y * y), k = speed * (0.35 + this.r() * 0.8); b.spawn(at.x + this.n.x * 0.03, at.y + this.n.y * 0.03, at.z + this.n.z * 0.03, (Math.cos(a) * h + this.n.x * 0.8) * k, (y + this.n.y * 0.6) * k + up, (Math.sin(a) * h + this.n.z * 0.8) * k, life * (0.5 + this.r() * 0.7)); } }
  private pop(at: Vec3, size: number, light: number) { this.flash.position.set(at.x, at.y, at.z).addScaledVector(this.n, 0.05); this.flashMax = size; this.flashT = 0; this.light.position.copy(this.flash.position).addScaledVector(this.n, 0.4); this.lightT = light; }
  reset() {
    this.decoyT = this.ashT = -1; this.beamT = this.waveT = this.burstT = this.flashT = this.symbolT = this.arcT = 9; this.lightT = 0; this.light.intensity = 0; this.sparks.reset(); this.shards.reset(); this.dust.reset(); this.born.array.fill(-99); this.born.needsUpdate = true;
    for (const o of [this.ripple, this.spot, this.rise, this.ash, this.beam, this.burstBall, this.wave, this.marks, this.flash, this.symbol, this.rib.mesh]) o.visible = false;
  }
  private scorch(at: Vec3, size: number) { const i = this.markI = (this.markI + 1) % N_MARK; q.setFromUnitVectors(Z, this.n).multiply(q2.setFromAxisAngle(Z, this.r() * TAU)); const h = 0.13 * size; v.set(at.x, at.y, at.z); for (const k of ['x', 'y', 'z'] as const) if (this.hi[k] - this.lo[k] > 2 * h) v[k] = Math.min(this.hi[k] - h, Math.max(this.lo[k] + h, v[k])); this.marks.setMatrixAt(i, m4.compose(v.addScaledVector(this.n, 0.006 + i * 0.0004), q, sc.setScalar(size))); this.marks.instanceMatrix.needsUpdate = true; this.born.setX(i, this.clock); this.born.needsUpdate = true; this.marks.visible = true; }
  onEvent(e: EventBody, s: State, muzzle: THREE.Vector3) {
    if (e.type === 'restored') return this.reset();
    if (e.type === 'echo' || e.type === 'pulse') {
      this.lo.set(-1e3, -1e3, -1e3); this.hi.set(1e3, 1e3, 1e3); v.set(e.from.x - e.to.x, e.from.y - e.to.y, e.from.z - e.to.z); if (e.hit === 'surface') this.surface(e.to, s); else this.n.copy(v).setY(0).normalize();
    }
    if (e.type === 'echo') {
      if (e.hit === 'none') return; this.pop(e.to, 0.7, 1.6);
      if (e.hit !== 'alien') { this.decoy.set(e.to.x, e.to.y, e.to.z).addScaledVector(this.n, 0.02); this.decoyT = 0; const u = this.ripple.material.uniforms; u.uLo.value.copy(this.lo); u.uHi.value.copy(this.hi); } else { this.symbolT = 0; this.symbol.position.set(e.to.x, e.to.y + 0.5, e.to.z); }
    } else if (e.type === 'pulse') {
      this.from.copy(muzzle); this.to.set(e.to.x, e.to.y, e.to.z); this.beamT = 0; this.arcTick = 1;
      if (e.hit === 'none') return; const weak = e.hit === 'closed'; this.pop(e.to, weak ? 0.5 : 1.1, weak ? 1 : 4); this.burst(this.sparks, e.to, weak ? 10 : 34, 3.6, 0.55, 0.8);
      if (weak) { this.symbolT = 0; this.symbol.position.set(e.to.x, e.to.y + 0.75, e.to.z).addScaledVector(this.n, 0.3); }
      if (e.hit === 'surface') { this.burst(this.dust, e.to, 7, 0.5, 1.1); if (!this.open) this.scorch(e.to, 0.8 + this.r() * 0.5); }
      if (e.hit === 'alien') { this.arcT = 0; this.arcAt.set(s.teacher.pos.x, 0, s.teacher.pos.z); }
      if (e.hit === 'lock') this.shatter(e.to, 26, 0.9);
    } else if (e.type === 'anchorBreak') { // id is an anchor name; fall back to the newest broken one
      const id = ANCHORS.includes(e.id as AnchorId) ? e.id as AnchorId : [...s.broken].pop(); if (id) { const p = anchorPos[id]; this.n.set(-Math.sin(p.face), 0, -Math.cos(p.face)); this.shatter(p, 60, 2.6); this.pop(p, 2.6, 9); }
    } else if (e.type === 'fact' && e.fact === 'defeated') { this.arcAt.set(s.teacher.pos.x, 0, s.teacher.pos.z); this.arcT = 0; this.n.set(0, 1, 0); this.ashT = 0; this.ash.material.uniforms.uAt.value.copy(this.arcAt); this.burst(this.sparks, { x: s.teacher.pos.x, y: 1.3, z: s.teacher.pos.z }, 40, 2.2, 1.1, 0.6); this.burstAt.set(s.teacher.pos.x, 1.4, s.teacher.pos.z); this.burstT = 0; }
  }
  private shatter(at: Vec3, n: number, size: number) { this.burst(this.shards, at, n, 3.6, 1.9, 1.8); this.burst(this.sparks, at, n, 5.5, 0.8, 1); this.wave.position.set(at.x, at.y, at.z).addScaledVector(this.n, 0.12); this.wave.quaternion.setFromUnitVectors(Z, this.n); this.wave.scale.setScalar(size); this.waveT = 0; this.burstAt.set(at.x, at.y, at.z); this.burstT = 0; }
  update(dt: number, camera: THREE.Camera) {
    this.clock += dt; this.eye.setFromMatrixPosition(camera.matrixWorld); this.sparks.update(dt); this.shards.update(dt); this.dust.update(dt); const px = (typeof innerHeight === 'number' ? innerHeight : 720) * Math.min(2, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1) * 0.69;
    if (this.decoyT >= 0) {
      const t = this.decoyT += dt, D = T.echo.decoySeconds, on = t < D; if (!on) this.decoyT = -1; q.setFromUnitVectors(Z, this.n); this.ripple.visible = this.spot.visible = this.rise.visible = on;
      const f = 1 - smooth(D - 0.6, D, t), u = this.ripple.material.uniforms, m = this.rise.material.uniforms; u.uT.value = t; u.uFade.value = f; this.ripple.position.copy(this.decoy); this.ripple.quaternion.copy(q);
      m.uT.value = t; m.uFade.value = f; m.uAt.value.copy(this.decoy); m.uN.value.copy(this.n); m.uPx.value = px;
      this.spot.position.copy(this.decoy); this.spot.quaternion.copy(q); this.spot.scale.setScalar(f * (1 + 0.3 * Math.sin(t * 26) * (Math.sin(t * 5) > 0 ? 1 : 0.3)));
    }
    if (this.ashT >= 0) { const t = this.ashT += dt, u = this.ash.material.uniforms; this.ash.visible = t < 8.5; u.uT.value = t; u.uPx.value = px; if (!this.ash.visible) this.ashT = -1; }
    this.beamT += dt; const bl = 0.3; this.beam.visible = this.beamT < bl; if (this.beam.visible) {
      const u = this.beam.material.uniforms, L = Math.max(0.2, this.from.distanceTo(this.to)); u.uT.value = this.beamT / bl; u.uLen.value = L; v.subVectors(this.to, this.from).divideScalar(L); w.addVectors(this.from, this.to).multiplyScalar(0.5); sc.subVectors(w, this.eye).cross(v); if (sc.lengthSq() < 1e-6) sc.set(1, 0, 0).cross(v); sc.normalize();
      const W = 0.085; q.set(0, 0, 0, 1); this.beam.matrix.set(sc.x * W, v.x * L, 0, w.x, sc.y * W, v.y * L, 0, w.y, sc.z * W, v.z * L, 1, w.z, 0, 0, 0, 1); this.beam.matrixWorldNeedsUpdate = true;
    }
    this.waveT += dt; this.wave.visible = this.waveT < 0.8; if (this.wave.visible) this.wave.material.uniforms.uT.value = this.waveT / 0.8;
    this.burstT += dt; this.burstBall.visible = this.burstT < 0.7; if (this.burstBall.visible) { const k = this.burstT / 0.7; this.burstBall.position.copy(this.burstAt); this.burstBall.scale.setScalar(0.15 + 1.9 * (1 - (1 - k) ** 3)); this.burstBall.rotation.y = k; this.burstBall.material.uniforms.uT.value = k; }
    this.markMat.uniforms.uT.value = this.clock; if (this.marks.visible && this.clock - this.born.getX(this.markI) > 16) this.marks.visible = false;
    this.flashT += dt; this.flash.visible = this.flashT < 0.35; if (this.flash.visible) { const k = this.flashT / 0.35; this.flash.scale.setScalar(this.flashMax * (0.6 + k)); this.flash.material.opacity = (1 - k) ** 1.5; }
    this.lightT = Math.max(0, this.lightT - dt * (3 + this.lightT * 6)); this.arcT += dt; const stun = T.teacher.stunSeconds * 0.9, arcs = this.arcT < stun;
    this.light.intensity = this.lightT * 1.6 + (this.decoyT >= 0 && this.lightT < 0.4 ? 0.4 : 0) + (arcs && this.lightT < 0.3 ? 0.5 + 0.35 * Math.sin(this.arcT * 40) : 0);
    this.symbolT += dt; this.symbol.visible = this.symbolT < 1.6; if (this.symbol.visible) { const k = this.symbolT; this.symbol.scale.setScalar(0.42 * Math.min(1, 0.4 + k * 6)); this.symbol.material.opacity = clamp01((1.6 - k) * 2.5); }
    this.lightning(dt, arcs);
  }
  /** One set of ribbons serves the beam's trailing arcs, the energy leaving an anchor, and the crackle that crawls over her while she is stunned. */
  private lightning(dt: number, arcs: boolean) {
    const beam = this.beamT < 0.34, out = this.burstT < 0.42; this.rib.mesh.visible = beam || out || arcs; if (!this.rib.mesh.visible) return;
    if ((this.arcTick += dt) > 0.045) {
      this.arcTick = 0; const r = this.r, a = sc, b = v; for (let s = 0; s < STRIPS; s++) this.rib.hide(s);
      if (beam) for (let s = 0; s < 3; s++) { const k = this.beamT / 0.34; a.lerpVectors(this.from, this.to, Math.min(0.9, k * (0.7 + r() * 0.5))); w.copy(this.to); b.copy(w); this.rib.bolt(s, a, b, 0.1 + 0.16 * k, 0.012 * (1 - k * 0.6), r); }
      if (out) for (let s = 3; s < 11; s++) { const an = r() * TAU, y = r() * 1.6 - 0.8, d = 0.5 + 1.5 * r(); a.copy(this.burstAt); b.copy(a).add(w.set(Math.cos(an) * d, y * d, Math.sin(an) * d)); this.rib.bolt(s, a, b, 0.3, 0.02 * (1 - this.burstT / 0.42) + 0.004, r); }
      if (arcs) for (let s = out ? 11 : 3; s < STRIPS; s++) { // hug an imagined body: wide at the coat, narrow at the throat, reaching for the shoulders
        const R = (y: number) => y < 1.2 ? 0.27 : y < 1.6 ? 0.24 : 0.13, y0 = 0.35 + r() * 1.6, y1 = Math.min(2.05, Math.max(0.2, y0 + (r() - 0.45) * 0.9)), t0 = r() * TAU, t1 = t0 + (r() - 0.5) * 2.4; this.rib.width[s] = 0.007 + 0.008 * r();
        for (let i = 0; i < PTS; i++) { const k = i / (PTS - 1), y = mix(y0, y1, k) + (r() - 0.5) * 0.06, t = mix(t0, t1, k) + (r() - 0.5) * 0.16, d = R(y) + (r() - 0.3) * 0.05, j = (s * PTS + i) * 3; this.rib.path[j] = this.arcAt.x + Math.cos(t) * d; this.rib.path[j + 1] = y; this.rib.path[j + 2] = this.arcAt.z + Math.sin(t) * d; }
      }
    }
    this.ribMat.uniforms.uK.value = beam || out ? 1 : 1 - 0.7 * clamp01(this.arcT / (T.teacher.stunSeconds * 0.9)); this.rib.face(this.eye);
  }
  dispose() { this.group.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); if (m.material) (m.material as THREE.Material).dispose(); if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); }); }
}

