/** HDR frame: scene -> air and contact shading (half size) -> bloom -> grade -> screen. Low quality never comes here. */
import * as THREE from 'three';
import type { Quality } from '../ui/settings.ts';
import { AIR_GLSL, type Atmosphere } from './atmosphere.ts';
import { KEY_GLSL, keyShadow } from './lit.ts';

export interface Look { exposure: number; tint: THREE.Color; shade: THREE.Color; saturation: number; contrast: number; vignette: number; fringe: number; grain: number; air: number; bloom: number }
export const newLook = (): Look => ({ exposure: 1.15, tint: new THREE.Color(1, 1, 1), shade: new THREE.Color(0, 0, 0), saturation: 1, contrast: 1, vignette: 0.3, fringe: 0, grain: 0.03, air: 1, bloom: 1 });

const VERT = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const DEPTH = `uniform sampler2D tDepth; uniform vec2 uNF; float lin(vec2 q){ float d = textureLod(tDepth, q, 0.).r; return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }`;
const NOISE = 'float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }';

const airFrag = (steps: number, ao: boolean) => /* glsl */`
varying vec2 u; ${DEPTH} ${NOISE} ${KEY_GLSL} ${AIR_GLSL}
uniform vec3 uCam, uX, uY, uF; uniform vec2 uTan, uPx; uniform float uAir;
vec3 viewAt(vec2 q){ float z = lin(q); return vec3((q * 2. - 1.) * uTan * z, -z); }
void main(){
  float z = lin(u), n0 = ign(gl_FragCoord.xy); vec3 ray = uF + uX * ((u.x * 2. - 1.) * uTan.x) + uY * ((u.y * 2. - 1.) * uTan.y); float len = length(ray);
  vec3 sum = vec3(0.);
  if (uAir > 0.) {
    float end = min(z, 16.), dt = end / float(${steps}); vec3 dir = ray / len;
    float phase = .55 + .9 * pow(max(0., dot(dir, normalize(aSunDir))), 3.);
    for (int i = 0; i < ${steps}; i++) {
      float s = (float(i) + n0) / float(${steps}); s = s * s * end; float w = 2. * (float(i) + n0) / float(${steps}) * dt; // finer steps near the eye
      vec3 p = uCam + ray * s, L = airLamps(p) * .024 + airSun(p) * (.075 * phase) + airFlash(p) * .07;
      if (uKey.w > .01) L *= mix(1., keyLit(p, 0., 3), .85 * uKey.w);
      L += aHaze.rgb * .012 * inBox(p, aHazeMin, aHazeMax);
      sum += L * airThick(p) * w * len * exp(-s * .02);
    }
    sum *= uAir;
  }
  float occ = 1.;
  ${ao ? `
  if (z < 18.) {
    vec3 P = viewAt(u), a = viewAt(u + vec2(uPx.x, 0.)) - P, b = P - viewAt(u - vec2(uPx.x, 0.)), c = viewAt(u + vec2(0., uPx.y)) - P, d = P - viewAt(u - vec2(0., uPx.y));
    vec3 N = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(d.z) ? c : d)); float R = .42, k = 0., spin = n0 * 6.283;
    vec2 rad = R / (z * 2. * uTan);
    for (int i = 0; i < 12; i++) { float f = (float(i) + .5) / 12., g = spin + float(i) * 2.39996; vec3 v = viewAt(u + vec2(cos(g), sin(g)) * f * rad) - P; float vv = dot(v, v); k += max(0., dot(v, N) - .012 - z * .002) / (vv + .02) * max(0., 1. - vv / (R * R)); }
    occ = mix(1., max(0., 1. - k * .105), smoothstep(18., 10., z) * smoothstep(.25, .8, z));
  }` : ''}
  gl_FragColor = vec4(sum, occ);
}`;
const BLUR = `varying vec2 u; uniform sampler2D tSrc; uniform vec2 uStep; ${DEPTH}
void main(){ float z = lin(u), W = .28; vec4 s = texture2D(tSrc, u) * W;
  for (int i = 1; i < 4; i++) for (int k = -1; k < 2; k += 2) { vec2 q = u + uStep * float(i * k) * 1.3; float w = (i == 1 ? .2 : i == 2 ? .12 : .05) * exp(-abs(lin(q) - z) / (z * .04 + .02)); s += textureLod(tSrc, q, 0.) * w; W += w; }
  gl_FragColor = s / W; }`;
const DOWN = `varying vec2 u; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFirst;
vec3 t(float x, float y){ vec3 c = texture2D(tSrc, u + vec2(x, y) * uPx).rgb; if (uFirst > 0.) { c = min(c, vec3(24.)); float l = max(c.r, max(c.g, c.b)), k = max(0., l - .85); k = k * k / (k + .5); c *= k / max(l, 1e-4); } return c; }
float kw(vec3 c){ return uFirst > 0. ? 1. / (1. + max(c.r, max(c.g, c.b))) : 1.; }
void main(){ vec3 a = t(0., 0.), b = t(-1., -1.) + t(1., -1.) + t(-1., 1.) + t(1., 1.); vec3 c = t(-2., 0.) + t(2., 0.) + t(0., -2.) + t(0., 2.), d = t(-2., -2.) + t(2., -2.) + t(-2., 2.) + t(2., 2.);
  vec3 s = a * .125 + b * .125 + c * .0625 + d * .03125; gl_FragColor = vec4(s * kw(s), 1.); }`;
const UPS = `varying vec2 u; uniform sampler2D tSrc, tAdd; uniform vec2 uPx; uniform float uMix;
void main(){ vec3 s = textureLod(tSrc, u, 0.).rgb * 4.; for (int x = -1; x < 2; x += 2) { s += textureLod(tSrc, u + vec2(float(x), 0.) * uPx, 0.).rgb * 2. + textureLod(tSrc, u + vec2(0., float(x)) * uPx, 0.).rgb * 2.; for (int y = -1; y < 2; y += 2) s += textureLod(tSrc, u + vec2(float(x), float(y)) * uPx, 0.).rgb; }
  gl_FragColor = vec4(texture2D(tAdd, u).rgb + s / 16. * uMix, 1.); }`;
const FINAL = `varying vec2 u; uniform sampler2D tSrc, tAir, tBloom; uniform vec2 uPx, uAirPx; uniform float uExposure, uSat, uContrast, uVig, uFringe, uGrain, uTime, uBloom, uSharp, uUseAir, uAspect; uniform vec3 uTint, uShade; ${DEPTH} ${NOISE}
vec3 RRT(vec3 v){ vec3 a = v * (v + .0245786) - .000090537, b = v * (.983729 * v + .4329510) + .238081; return a / b; }
vec3 aces(vec3 c){ const mat3 A = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777), B = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602); return clamp(B * RRT(A * (c / .6)), 0., 1.); }
vec4 air(){ if (uUseAir < .5) return vec4(0., 0., 0., 1.); float z = lin(u); vec2 g = u / uAirPx - .5, f = fract(g), o = (floor(g) + .5) * uAirPx; vec4 s = vec4(0.); float W = 0.;
  for (int i = 0; i < 4; i++) { vec2 k = vec2(float(i - 2 * (i / 2)), float(i / 2)), q = o + k * uAirPx; float w = (k.x > .5 ? f.x : 1. - f.x) * (k.y > .5 ? f.y : 1. - f.y) * exp(-abs(lin(q) - z) / (z * .05 + .02)) + 1e-4; s += textureLod(tAir, q, 0.) * w; W += w; } return s / W; }
void main(){
  vec2 e = u - .5; float r2 = dot(e * vec2(uAspect / 1.78, 1.), e * vec2(uAspect / 1.78, 1.)); vec3 c;
  if (uFringe > 0.) { vec2 o = e * r2 * uFringe; c = vec3(texture2D(tSrc, u + o).r, texture2D(tSrc, u).g, texture2D(tSrc, u - o).b); } else c = texture2D(tSrc, u).rgb;
  if (uSharp > 0.) { vec3 a = texture2D(tSrc, u + vec2(uPx.x, 0.)).rgb, b = texture2D(tSrc, u - vec2(uPx.x, 0.)).rgb, d = texture2D(tSrc, u + vec2(0., uPx.y)).rgb, f = texture2D(tSrc, u - vec2(0., uPx.y)).rgb, lo = min(c, min(min(a, b), min(d, f))), hi = max(c, max(max(a, b), max(d, f))); c = clamp(c + (c * 4. - a - b - d - f) * uSharp, lo, hi); }
  vec4 A = air(); float l0 = dot(c, vec3(.3, .59, .11)); c *= mix(A.a, 1., smoothstep(.7, 1.6, l0)); c += A.rgb;
  c += texture2D(tBloom, u).rgb * uBloom;
  c = aces(c * uExposure * uTint);
  c = pow(c, vec3(1. / 2.2)); // grade in display space
  float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, uSat); c = mix(c, c * c * (3. - 2. * c), uContrast - 1.); c += uShade * (1. - l) * (1. - l);
  c *= 1. - uVig * smoothstep(.1, .6, r2);
  vec3 g = fract(vec3(gl_FragCoord.xyx + fract(uTime * 7.13) * 611.) * .1031); g += dot(g, g.yzx + 33.33); c += (fract((g.x + g.y) * g.z) - .5) * uGrain * (1.1 - l);
  gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
}`;

const LEVELS = 6;
export class Post {
  readonly scene: THREE.WebGLRenderTarget; scale = 1;
  private air: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget]; private down: THREE.WebGLRenderTarget[] = []; private up: THREE.WebGLRenderTarget[] = [];
  private quad: THREE.Mesh; private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private stage = new THREE.Scene();
  private mAir: THREE.ShaderMaterial; private mBlur: THREE.ShaderMaterial; private mDown: THREE.ShaderMaterial; private mUp: THREE.ShaderMaterial; private mFinal: THREE.ShaderMaterial;
  private w = 1; private h = 1; private div: number; private x = new THREE.Vector3(); private y = new THREE.Vector3(); private f = new THREE.Vector3();
  constructor(quality: Quality, air: Atmosphere) {
    const high = quality === 'high', half = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }; this.div = high ? 2 : 3;
    this.scene = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: high ? 4 : 2, generateMipmaps: false });
    this.scene.depthTexture = new THREE.DepthTexture(2, 2, THREE.UnsignedIntType);
    this.air = [new THREE.WebGLRenderTarget(2, 2, half), new THREE.WebGLRenderTarget(2, 2, half)];
    for (let i = 0; i < LEVELS; i++) { this.down.push(new THREE.WebGLRenderTarget(2, 2, half)); if (i < LEVELS - 1) this.up.push(new THREE.WebGLRenderTarget(2, 2, half)); }
    const m = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    const v2 = () => ({ value: new THREE.Vector2() }), v3 = () => ({ value: new THREE.Vector3() }), n = () => ({ value: 0 }), t = () => ({ value: null }), d = { value: this.scene.depthTexture }, nf = v2();
    this.mAir = m(airFrag(high ? 20 : 12, high), { tDepth: d, uNF: nf, uCam: v3(), uX: v3(), uY: v3(), uF: v3(), uTan: v2(), uPx: v2(), uAir: n(), ...keyShadow, ...air.uniforms });
    this.mBlur = m(BLUR, { tSrc: t(), uStep: v2(), tDepth: d, uNF: nf }); this.mDown = m(DOWN, { tSrc: t(), uPx: v2(), uFirst: n() }); this.mUp = m(UPS, { tSrc: t(), tAdd: t(), uPx: v2(), uMix: n() });
    this.mFinal = m(FINAL, { tSrc: t(), tAir: t(), tBloom: t(), tDepth: d, uNF: nf, uPx: v2(), uAirPx: v2(), uTint: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, ...Object.fromEntries(['uExposure', 'uSat', 'uContrast', 'uVig', 'uFringe', 'uGrain', 'uTime', 'uBloom', 'uSharp', 'uUseAir', 'uAspect'].map(k => [k, n()])) });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mFinal); this.quad.frustumCulled = false; this.stage.add(this.quad);
  }
  /** Canvas size in pixels; `scale` shrinks only what is rendered inside, so stepping it never touches the canvas. */
  resize(w: number, h: number, scale = this.scale) {
    this.scale = scale; const W = Math.max(2, Math.round(w * scale)), H = Math.max(2, Math.round(h * scale)); if (W === this.w && H === this.h) return; this.w = W; this.h = H;
    this.scene.setSize(W, H); const aw = Math.ceil(W / this.div), ah = Math.ceil(H / this.div); for (const a of this.air) a.setSize(aw, ah);
    for (let i = 0; i < LEVELS; i++) { const s = 2 ** (i + 1), bw = Math.max(2, Math.floor(W / s)), bh = Math.max(2, Math.floor(H / s)); this.down[i].setSize(bw, bh); this.up[i]?.setSize(bw, bh); }
  }
  /** Start compiling every pass; each is built for the target it is drawn to. */
  warm(r: THREE.WebGLRenderer) {
    for (const m of [this.mAir, this.mBlur, this.mDown, this.mUp, this.mFinal]) { this.quad.material = m; r.setRenderTarget(m === this.mFinal ? null : this.scene); r.compile(this.stage, this.cam); }
  }
  private pass(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; r.setRenderTarget(to); r.render(this.stage, this.cam); }
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, look: Look, time: number) {
    r.setRenderTarget(this.scene); r.render(scene, cam);
    const auto = r.autoClear; r.autoClear = false;
    const a = this.mAir.uniforms, tan = Math.tan(cam.fov * Math.PI / 360); cam.matrixWorld.extractBasis(this.x, this.y, this.f);
    a.uNF.value.set(cam.near, cam.far); a.uCam.value.setFromMatrixPosition(cam.matrixWorld); a.uX.value.copy(this.x); a.uY.value.copy(this.y); a.uF.value.copy(this.f).negate(); a.uTan.value.set(tan * cam.aspect, tan); a.uPx.value.set(1 / this.w, 1 / this.h); a.uAir.value = look.air;
    this.pass(r, this.mAir, this.air[0]);
    const b = this.mBlur.uniforms, ax = 1 / this.air[0].width, ay = 1 / this.air[0].height;
    b.tSrc.value = this.air[0].texture; b.uStep.value.set(ax, 0); this.pass(r, this.mBlur, this.air[1]); b.tSrc.value = this.air[1].texture; b.uStep.value.set(0, ay); this.pass(r, this.mBlur, this.air[0]);
    let src: THREE.WebGLRenderTarget = this.scene; const d = this.mDown.uniforms, u = this.mUp.uniforms;
    for (let i = 0; i < LEVELS; i++) { d.tSrc.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i ? 0 : 1; this.pass(r, this.mDown, this.down[i]); src = this.down[i]; }
    for (let i = LEVELS - 2; i >= 0; i--) { u.tSrc.value = src.texture; u.tAdd.value = this.down[i].texture; u.uPx.value.set(1 / src.width, 1 / src.height); u.uMix.value = 0.9; this.pass(r, this.mUp, this.up[i]); src = this.up[i]; }
    const f = this.mFinal.uniforms; f.tSrc.value = this.scene.texture; f.tAir.value = this.air[0].texture; f.tBloom.value = src.texture; f.uPx.value.set(1 / this.w, 1 / this.h); f.uAirPx.value.set(ax, ay); f.uUseAir.value = 1; f.uAspect.value = cam.aspect;
    f.uExposure.value = look.exposure; f.uTint.value.copy(look.tint); f.uShade.value.copy(look.shade); f.uSat.value = look.saturation; f.uContrast.value = look.contrast; f.uVig.value = look.vignette; f.uFringe.value = look.fringe; f.uGrain.value = look.grain; f.uTime.value = time; f.uBloom.value = 0.075 * look.bloom; f.uSharp.value = this.scale < 0.96 ? 0.12 : 0;
    this.pass(r, this.mFinal, null); r.autoClear = auto;
  }
  dispose() { for (const t of [this.scene, ...this.air, ...this.down, ...this.up]) t.dispose(); this.scene.depthTexture?.dispose(); for (const m of [this.mAir, this.mBlur, this.mDown, this.mUp, this.mFinal]) m.dispose(); this.quad.geometry.dispose(); }
}
