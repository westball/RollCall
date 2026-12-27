/** Rain on glass, the projector beam and the PA panels: the few custom shaders in the school. */
import * as THREE from 'three';

/** Uniforms shared by the yard and the panes in front of it. dusk 0 = low gold sun under cloud, 1 = night. */
export interface Weather { t: { value: number }; dusk: { value: number }; flash: { value: number }; pic: { value: THREE.Texture } }
/** One painted picture: R = tree line (upper half) and near bare trees (lower half), G = chain-link fence, B = tiling noise. */
function yardPicture(low: boolean): THREE.Texture {
  const N = low ? 512 : 1024, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!; let s = 41; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, rr = (a: number, b: number) => a + (b - a) * R();
  g.scale(N / 1024, N / 1024); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; g.strokeStyle = g.fillStyle = '#f00';
  const wrap = (f: (o: number) => void) => { for (const o of [-1024, 0, 1024]) f(o); };
  const limb = (x: number, y: number, a: number, l: number, w: number, n: number, foot: number) => { const x1 = x + Math.cos(a) * l, y1 = y + Math.sin(a) * l; wrap(o => { g.lineWidth = w; g.beginPath(); g.moveTo(x + o, y); g.quadraticCurveTo((x + x1) / 2 + o + rr(-3, 3), (y + y1) / 2, x1 + o, y1); g.stroke(); }); if (n) for (let i = 0; i < (n > 3 ? 2 : 3); i++) limb(x1, y1, a + rr(-0.75, 0.75), l * rr(0.62, 0.86), w * 0.62, n - 1, foot); };
  // far line: a low mass with ragged tops
  for (let i = 0; i < 90; i++) { const x = R() * 1024, h = rr(90, 260) * (0.7 + 0.3 * Math.sin(x * 0.0123)); wrap(o => { for (let k = 0; k < 9; k++) { g.beginPath(); g.ellipse(x + o + rr(-26, 26), 512 - h * rr(0.2, 0.95), rr(9, 26), rr(12, 34), 0, 0, 7); g.fill(); } }); }
  g.fillRect(0, 440, 1024, 72);
  for (let i = 0; i < 14; i++) limb(R() * 1024, 470, -1.57 + rr(-0.1, 0.1), rr(70, 120), rr(4, 8), 4, 0);
  // near trees, bare
  g.save(); g.beginPath(); g.rect(0, 516, 1024, 508); g.clip(); for (const x of [110, 420, 760]) { wrap(o => g.fillRect(x + o - 9, 850, 18, 174)); limb(x, 860, -1.57 + rr(-0.12, 0.12), rr(92, 118), 15, 6, 0); } g.restore();
  // fence: 4.8 m by 2.4 m
  g.strokeStyle = g.fillStyle = '#0f0'; g.lineWidth = 2.6; for (let i = -40; i < 80; i++) { g.beginPath(); g.moveTo(i * 25.6, 60); g.lineTo(i * 25.6 + 964, 1024); g.moveTo(i * 25.6, 60); g.lineTo(i * 25.6 - 964, 1024); g.stroke(); } for (const x of [0, 512]) g.fillRect(x, 0, 22, 1024); g.fillRect(0, 52, 1024, 18);
  const d = g.getImageData(0, 0, N, N); let amp = 0.5; const F = new Float32Array(N * N);
  for (let f = 4; f <= 64; f *= 2, amp *= 0.55) { const L = new Float32Array(f * f).map(() => R()); for (let y = 0, i = 0; y < N; y++) { const q = y / N * f, y0 = Math.floor(q), v = q - y0, w = v * v * (3 - 2 * v), r0 = (y0 % f) * f, r1 = ((y0 + 1) % f) * f; for (let x = 0; x < N; x++, i++) { const p = x / N * f, x0 = Math.floor(p), u = p - x0, k = u * u * (3 - 2 * u), a = x0 % f, b = (x0 + 1) % f, t = L[r0 + a] + (L[r0 + b] - L[r0 + a]) * k; F[i] += amp * (t + (L[r1 + a] + (L[r1 + b] - L[r1 + a]) * k - t) * w); } } }
  for (let i = 0; i < F.length; i++) d.data[i * 4 + 2] = Math.max(0, Math.min(255, F[i] * 235));
  g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; return t;
}
export const weather = (low: boolean): Weather => ({ t: { value: 0 }, dusk: { value: 0 }, flash: { value: 0 }, pic: { value: yardPicture(low) } });

/** The yard in window space: x along the wall, y up, z out from it. */
const YARD = /* glsl */`
uniform float t, dusk, flash; uniform sampler2D pic;
float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 skyAt(vec3 d){
  float e = d.y / max(length(d.xz), .05); vec2 c = d.xz / (abs(d.y) + .22) * .11 + vec2(t * .0016, 0.); float n = texture2D(pic, c).b, m = texture2D(pic, c * 2.7 + .3).b;
  float k = smoothstep(.32, .72, n * .7 + m * .3);
  vec3 low = mix(vec3(1.05, .62, .19), vec3(.034, .06, .078), dusk), mid = mix(vec3(.4, .26, .125), vec3(.014, .028, .04), dusk), top = mix(vec3(.14, .13, .12), vec3(.005, .011, .017), dusk);
  vec3 s = mix(low, mid, smoothstep(.02, .3, e)); s = mix(s, top, smoothstep(.25, 1.1, e)); s *= mix(1.15, .45, k * smoothstep(.0, .35, e));
  return s + flash * vec3(.75, .85, 1.1) * (.35 + .9 * (1. - k)) ;
}
vec3 lampAt(vec3 o, vec3 d){ // street lamps, 15 m out
  float a = (15. - o.z) / max(d.z, .02); vec3 p = o + d * a; float x = mod(p.x + 17., 22.) - 11.; vec2 q = vec2(x, p.y - 4.3); float r = dot(q, q);
  return vec3(1., .62, .28) * mix(.35, 1.15, dusk) * (.05 / (r + .012) + .11 * exp(-r * .5));
}
vec3 yard(vec3 o, vec3 d){
  d.z = max(d.z, .02); vec3 haze = mix(vec3(.42, .255, .09), vec3(.015, .029, .038), dusk) + flash * vec3(.25, .3, .4), s = skyAt(d);
  float a = (36. - o.z) / d.z; vec3 p = o + d * a; vec2 u = vec2(p.x / 46., (p.y + .5) / 12.);
  if (u.y < 1.) { float m = u.y < 0. ? 1. : texture2D(pic, vec2(u.x, .5 + clamp(u.y, 0., 1.) * .497)).r; s = mix(s, mix(vec3(.05, .042, .03), haze, .42), m); }
  s += lampAt(o, d);
  a = (19. - o.z) / d.z; p = o + d * a; u = vec2(p.x / 21. + .27, (p.y + .5) / 9.); if (u.y > 0. && u.y < .985) s = mix(s, mix(vec3(.022, .018, .014), haze, .13), texture2D(pic, vec2(u.x, .003 + u.y * .49)).r);
  if (d.y < 0.) { // wet ground
    float b = (-.35 - o.y) / d.y; vec3 q = o + d * b; if (q.z > 0. && q.z < 36.) {
      float n = texture2D(pic, q.xz * .043).b, pud = smoothstep(.44, .52, n), rip = texture2D(pic, q.xz * .9 + vec2(0., t * .21)).b - .5, grain = texture2D(pic, q.xz * .37).b;
      vec3 rd = normalize(vec3(d.x + rip * .16 * (1.4 - pud), -d.y + rip * .1, d.z)); float f = pow(1. - clamp(-d.y / length(d), 0., 1.), 3.);
      vec3 g = mix(vec3(.05, .046, .036), vec3(.075, .07, .045), grain) * mix(vec3(1.5, 1.1, .7), vec3(.2, .24, .34), dusk) * (1. + flash * 2.);
      float tr = smoothstep(.16, .3, rd.y / max(rd.z, .02) + (grain - .5) * .1); vec3 r = mix(vec3(.03, .026, .02) + haze * .2, skyAt(rd), tr) + lampAt(q, rd) * .8;
      s = mix(mix(g, g * .4 + r, clamp(f * mix(.4, 1., pud) + pud * .16, 0., 1.)), haze, 1. - exp(-q.z * .018)); }
  }
  a = (8.5 - o.z) / d.z; p = o + d * a; u = vec2(p.x / 4.8, (p.y + .35) / 2.4); if (u.y > 0. && u.y < 1.) s = mix(s, mix(vec3(.05, .05, .045), haze, .12), texture2D(pic, u).g * .85);
  for (int i = 0; i < 2; i++) { float k = float(i), D = 1.5 + 4. * k; p = o + d * (D - o.z) / d.z; vec2 c = vec2(p.x * (15. - 5. * k) + p.y * .7, p.y * .55 + t * (4.2 - k)); float id = floor(c.x); c.y += h1(vec2(id, k)) * 17.; float on = step(.72, h1(vec2(id, floor(c.y) + k * 9.))); s += on * smoothstep(.5, .1, abs(fract(c.x) - .5)) * smoothstep(0., .5, fract(c.y)) * smoothstep(1., .8, fract(c.y)) * .05 * (haze + s); }
  return s;
}
vec3 inWindow(vec3 v, vec2 w){ return vec3(v.x * -w.y + v.z * w.x, v.y, dot(v.xz, w)); }`;
const V = /* glsl */`attribute vec3 wall; varying vec3 vW; varying vec3 vP; varying vec2 vU; void main(){ vW = wall; vP = (modelMatrix * vec4(position, 1.)).xyz; vU = uv; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`;
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
/** What stands behind the windows. `wall` = outward direction (xz) and distance of the wall along it. */
export const yardMaterial = (w: Weather) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...w }, vertexShader: V,
  fragmentShader: `varying vec3 vW, vP; varying vec2 vU; ${YARD}
    void main(){ vec3 o = inWindow(cameraPosition, vW.xy); o.z -= vW.z; gl_FragColor = vec4(yard(o, normalize(inWindow(vP - cameraPosition, vW.xy))), 1.); ${OUT} }` });
/** Panes: beads and running drops that bend the yard behind them, breath fog, grime in the corners. uv = metres on the pane. */
export const rainGlass = (w: Weather, low: boolean) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...w }, vertexShader: V, defines: low ? { LOW: 1 } : {},
  fragmentShader: `varying vec3 vW, vP; varying vec2 vU; ${YARD}
    float beads(vec2 p){ vec2 c = floor(p), f = fract(p) - .5; float r = h1(c), z = .12 + .3 * h1(c + 5.); vec2 o = (vec2(h1(c + 1.7), h1(c + 3.1)) - .5) * .5; return step(.6, r) * smoothstep(z, z * .15, length((f - o) * vec2(1., .82))); }
    float runs(vec2 p){ float id = floor(p.x), s = h1(vec2(id, 2.)), y = p.y + t * (.03 + .1 * s) + s * 9., c = floor(y), f = fract(y), n = h1(vec2(id, c)); if (n < .5) return 0.;
      float x = fract(p.x) - .5 - (n - .75) * .9 - .12 * sin(y * 21. + n * 30.) * sin(y * 7.), head = smoothstep(.17, .03, length(vec2(x, (f - .16) * 3.2)));
      return max(head, smoothstep(.09, .0, abs(x)) * smoothstep(.16, .22, f) * smoothstep(1., .3, f) * (.35 + .4 * h1(vec2(id, floor(y * 46.))))); }
    float water(vec2 p){ return max(max(beads(p * vec2(23., 21.)) * .8, beads(p * 52. + 9.) * .5), runs(p * vec2(7.5, 1.15))); }
    void main(){
      vec3 o = inWindow(cameraPosition, vW.xy); o.z -= vW.z; vec3 d = normalize(inWindow(vP - cameraPosition, vW.xy)); float far = length(vP - cameraPosition);
      float e = .0011, a = water(vU), m = smoothstep(.06, .3, a), n = texture2D(pic, vU * .35).b, n2 = texture2D(pic, vU * 1.9).b;
      vec3 haze = mix(vec3(.3, .19, .08), vec3(.015, .027, .034), dusk) + flash * vec3(.2, .24, .32);
      float fog = .035 + .16 * smoothstep(.5, .75, n) + .05 * n2; vec4 c = vec4(haze * .55, fog);
      #ifdef LOW
        vec3 r = skyAt(vec3(d.x, .5, d.z)); vec3 g = r;
      #else
        vec2 g2 = vec2(water(vU + vec2(e, 0.)) - a, water(vU + vec2(0., e)) - a) / e * .012; vec3 r = yard(o, normalize(d + vec3(g2.x * (vW.x - vW.y), g2.y, 0.) * 2.4)), g = r * (.55 + .45 * a) + vec3(1., .95, .85) * smoothstep(.12, .5, g2.y) * .25 * (.1 + dot(haze, vec3(.6)));
      #endif
      m *= smoothstep(7., 1.5, far) * .85 + .15; c = mix(c, vec4(g, .92), m * .92); gl_FragColor = c; ${OUT}
    }`
});
/** Dusty cone: additive, brighter near the lens, drifting motes of density. */
export const beamMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, k: { value: 1 } },
  vertexShader: 'varying vec2 u; varying vec3 w; void main(){ u = uv; w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec2 u; varying vec3 w; uniform float t, k;
    void main(){ float n = .75 + .25 * sin(w.x * 5. + t * .3) * sin(w.y * 7. - t * .2) * sin(w.z * 3. + t * .15); gl_FragColor = vec4(vec3(1., .9, .66) * n * k * (.02 + .11 * (1. - u.y) * (1. - u.y)), 1.); }`
});
/** PA panel face. mode 0 idle, 1 warning (white line grows), 2 listen (blue bar shrinks). */
export const paMaterial = () => new THREE.ShaderMaterial({
  uniforms: { mode: { value: 0 }, k: { value: 0 } },
  vertexShader: 'varying vec2 u; void main(){ u = uv; vec4 p = vec4(position, 1.);\n#ifdef USE_INSTANCING\np = instanceMatrix * p;\n#endif\ngl_Position = projectionMatrix * modelViewMatrix * p; }',
  fragmentShader: `varying vec2 u; uniform float mode, k;
    void main(){ vec3 c = vec3(.012, .016, .02); float x = abs(u.x - .5) * 2.; float y = abs(u.y - .5) * 2.;
      if (mode < .5) { c += vec3(.35, .05, .02) * smoothstep(.06, .02, length((u - vec2(.93, .5)) * vec2(1., .3))); }
      else if (mode < 1.5) { c += vec3(1.5) * step(x, k * .94) * step(y, .14); }
      else { c += vec3(.12, .75, 1.7) * step(x, k * .94) * step(y, .62); c += vec3(.02, .1, .2) * step(x, .94) * step(y, .62); c += vec3(.2,.9,1.8) * step(.9, y); }
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});
