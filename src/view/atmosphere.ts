/** The air in the school: which lamps glow through it, sun through the classroom windows, the flashlight beam and floating dust.
 *  post.ts marches the same uniforms per pixel; the dust reads them per mote, so both always agree. */
import * as THREE from 'three';
import { openings, isOpen, roomAt, rooms } from '../world/level.ts';
import type { RoomId, State } from '../game/types.ts';
import type { BakeLight, Baker } from './build.ts';

export const LAMPS = 8, HOLES = 8;
const v4s = (n: number) => Array.from({ length: n }, () => new THREE.Vector4()), v3s = (n: number) => Array.from({ length: n }, () => new THREE.Vector3());

/** light(p): in-scattered light at a point, before density. thick(p): how much dust hangs there. */
export const AIR_GLSL = /* glsl */`
#define LAMPS ${LAMPS}
#define HOLES ${HOLES}
uniform vec4 aLamp[LAMPS], aTint[LAMPS]; uniform vec3 aMin[LAMPS], aMax[LAMPS]; uniform int aCount;
uniform vec4 aHole[HOLES]; uniform vec3 aSunDir, aSunTint, aSunMin, aSunMax; uniform float aSun;
uniform vec3 aFlashPos, aFlashDir; uniform float aFlash, aTime; uniform vec4 aHaze; uniform vec3 aHazeMin, aHazeMax;
float inBox(vec3 p, vec3 a, vec3 b){ vec3 s = step(a, p) * step(p, b); return s.x * s.y * s.z; }
vec3 airLamps(vec3 p){
  vec3 s = vec3(0.);
  for (int i = 0; i < LAMPS; i++) { if (i >= aCount) break;
    vec3 d = p - aLamp[i].xyz; float r2 = dot(d, d), R = aLamp[i].w, f = max(0., 1. - r2 / (R * R)); if (f <= 0.) continue;
    float cone = mix(1., smoothstep(.25, .8, -d.y / sqrt(r2 + 1e-4)), step(0., aTint[i].w)) * abs(aTint[i].w);
    s += aTint[i].rgb * (cone * f * f / (.12 + r2) * inBox(p, aMin[i], aMax[i]));
  }
  return s;
}
vec3 airSun(vec3 p){
  if (aSun <= 0. || inBox(p, aSunMin, aSunMax) < .5) return vec3(0.);
  float t = (aSunMin.x - p.x) / aSunDir.x; vec2 q = vec2(p.z + aSunDir.z * t, p.y + aSunDir.y * t); float f = 0.;
  for (int i = 0; i < HOLES; i++) { vec4 h = aHole[i]; vec2 e = min(q - h.xy, h.zw - q); f = max(f, clamp(min(e.x, e.y) / .07 + .5, 0., 1.)); }
  float streak = .55 + .45 * sin(q.x * 7.3 + sin(q.x * 2.9) * 2. + aTime * .05) * sin(q.x * 3.1 - q.y * 1.7) + .35 * sin(q.x * 1.9 + q.y * 5.3 + 1.); // leaves and dirty glass break the beam up
  return aSunTint * (f * aSun * max(.15, streak) * 1.5);
}
vec3 airFlash(vec3 p){
  if (aFlash <= 0.) return vec3(0.);
  vec3 d = p - aFlashPos; float r = length(d), c = dot(d / r, aFlashDir); return vec3(1., .93, .8) * aFlash * smoothstep(.905, .985, c) / (.6 + r * r) * smoothstep(.15, 1.1, r);
}
float airThick(vec3 p){
  vec3 q = p * vec3(1.1, 1.9, 1.1) + vec3(aTime * .05, -aTime * .03, aTime * .04);
  float n = .72 + .28 * sin(q.x * 1.7 + sin(q.z * 1.3)) * sin(q.y * 1.9 + q.x * .6) + .16 * sin(q.z * 3.7 + q.y * 2.1 + sin(q.x * 4.1));
  return n * (1. + aHaze.w * exp(-p.y * 1.7) * inBox(p, aHazeMin, aHazeMax));
}`;

interface Slot { l: BakeLight | null; k: number }

export class Atmosphere {
  readonly uniforms = {
    aLamp: { value: v4s(LAMPS) }, aTint: { value: v4s(LAMPS) }, aMin: { value: v3s(LAMPS) }, aMax: { value: v3s(LAMPS) }, aCount: { value: 0 },
    aHole: { value: v4s(HOLES) }, aSunDir: { value: new THREE.Vector3(-1, 1, 0) }, aSunTint: { value: new THREE.Vector3() }, aSunMin: { value: new THREE.Vector3() }, aSunMax: { value: new THREE.Vector3() }, aSun: { value: 0 },
    aFlashPos: { value: new THREE.Vector3() }, aFlashDir: { value: new THREE.Vector3(0, 0, -1) }, aFlash: { value: 0 }, aTime: { value: 0 },
    aHaze: { value: new THREE.Vector4(0, 0, 0, 0) }, aHazeMin: { value: new THREE.Vector3() }, aHazeMax: { value: new THREE.Vector3() }
  };
  readonly dust: THREE.Points;
  private slots: Slot[] = Array.from({ length: LAMPS - 1 }, () => ({ l: null, k: 0 }));
  private mat: THREE.ShaderMaterial; private sun: BakeLight | undefined;

  constructor(motes: number) {
    const g = new THREE.BufferGeometry(), a = new Float32Array(motes * 3), b = new Float32Array(motes * 4); let s = 7;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < motes; i++) { a.set([rnd(), rnd(), rnd()], i * 3); b.set([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 6.28, 0.35 + rnd() * rnd()], i * 4); }
    g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('drift', new THREE.BufferAttribute(b, 4));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...this.uniforms, uPx: { value: 720 } },
      vertexShader: `attribute vec4 drift; uniform float uPx; varying vec4 vC; ${AIR_GLSL}
        void main(){
          vec3 box = vec3(9., 3.4, 9.), o = position * box + vec3(drift.x * aTime * .06 + .15 * sin(aTime * .3 + drift.z), -aTime * (.012 + .02 * drift.w) + .1 * sin(aTime * .23 + drift.z * 2.), drift.y * aTime * .06);
          vec3 c = cameraPosition - box * .5; vec3 p = mod(o - c, box) + c;
          vec4 m = viewMatrix * vec4(p, 1.); float z = -m.z;
          vec3 e = airLamps(p) * .5 + airSun(p) * 1.5 + airFlash(p) * 2.4 + vec3(.01);
          float tw = .65 + .35 * sin(aTime * 1.7 + drift.z * 9.);
          vC = vec4(min(e, vec3(3.)) * tw * drift.w, smoothstep(.35, .9, z) * smoothstep(6., 3.5, z));
          gl_Position = projectionMatrix * m; gl_PointSize = clamp(uPx * .0052 * (.6 + drift.w) / max(z, .2), 1.2, 14.);
        }`,
      fragmentShader: 'varying vec4 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC.rgb * vC.a * smoothstep(1., .15, r) * .8, 1.); }'
    });
    this.dust = new THREE.Points(g, this.mat); this.dust.frustumCulled = false; this.dust.renderOrder = 4; this.dust.name = 'dust';
    const gym = rooms.gym; this.uniforms.aHazeMin.value.set(gym.x0, 0, gym.z0); this.uniforms.aHazeMax.value.set(gym.x1, gym.h, gym.z1);
  }
  /** Forget which lamps were glowing (new game, restore). */
  reset() { for (const s of this.slots) { s.l = null; s.k = 0; } }

  update(o: { baker: Baker; state: State; cam: THREE.Vector3; look: THREE.Vector3; dt: number; time: number; px: number; flash: { pos: THREE.Vector3; dir: THREE.Vector3; k: number }; ring: { pos: THREE.Vector3; k: number }; level: Record<RoomId, number> }) {
    const u = this.uniforms, here = roomAt(o.cam); u.aTime.value = o.time; this.mat.uniforms.uPx.value = o.px;
    u.aFlashPos.value.copy(o.flash.pos); u.aFlashDir.value.copy(o.flash.dir); u.aFlash.value = o.flash.k;
    const near = new Set<RoomId>(); if (here) { near.add(here); for (const q of openings) if (isOpen(q, o.state.facts)) { if (q.a === here) near.add(q.b); if (q.b === here) near.add(q.a); } }
    // rank lamps by how much they show, a little ahead of the eye
    const px = o.cam.x + o.look.x * 3, pz = o.cam.z + o.look.z * 3, rank: { l: BakeLight; s: number }[] = [];
    for (const l of o.baker.lights) {
      if (l.sun || (l.on && !l.on(o.baker.ctx)) || l.i < 0.5) continue;
      const id = l.rooms?.[0] ?? roomAt({ x: l.p[0], z: l.p[2] }); if (!id || !near.has(id)) continue;
      const d2 = (l.p[0] - px) ** 2 + (l.p[2] - pz) ** 2; rank.push({ l, s: l.i / (6 + d2) * (id === here ? 1.6 : 1) });
    }
    rank.sort((a, b) => b.s - a.s); const want = new Set(rank.slice(0, this.slots.length).map(r => r.l));
    for (const s of this.slots) if (s.l) { const on = want.has(s.l); s.k = Math.min(1, Math.max(0, s.k + (on ? 1 : -1) * o.dt / 0.5)); if (on) want.delete(s.l); else if (s.k <= 0) s.l = null; }
    for (const l of want) { const s = this.slots.find(q => !q.l); if (!s) break; s.l = l; s.k = o.dt === 0 ? 1 : 0; }
    let n = 0;
    for (const s of this.slots) if (s.l && s.k > 0) {
      const l = s.l, id = l.rooms?.[0] ?? roomAt({ x: l.p[0], z: l.p[2] })!, r = rooms[id], k = l.i * s.k * o.level[id];
      u.aLamp.value[n].set(l.p[0], l.p[1], l.p[2], l.r); u.aTint.value[n].set(l.c[0] * k, l.c[1] * k, l.c[2] * k, l.p[1] > 2.2 && l.i > 0.9 ? 1 : -0.35);
      u.aMin.value[n].set(r.x0, 0, r.z0); u.aMax.value[n].set(r.x1, r.h, r.z1); n++;
    }
    if (o.ring.k > 0.01) { // the creature's face, blue in the dusty air
      u.aLamp.value[n].set(o.ring.pos.x, o.ring.pos.y, o.ring.pos.z, 3.2); u.aTint.value[n].set(0.12 * o.ring.k, 0.42 * o.ring.k, 1 * o.ring.k, -0.3);
      const r = rooms[roomAt(o.ring.pos) ?? 'west']; u.aMin.value[n].set(r.x0 - 0.5, 0, r.z0 - 0.5); u.aMax.value[n].set(r.x1 + 0.5, r.h, r.z1 + 0.5); n++;
    }
    u.aCount.value = n;
    this.sun ??= o.baker.lights.find(l => l.sun);
    const sun = this.sun?.sun; u.aSun.value = sun && near.has('class104') && (!this.sun!.on || this.sun!.on(o.baker.ctx)) ? 1 : 0;
    if (sun) {
      const r = rooms.class104, c = this.sun!; u.aSunDir.value.set(...sun.dir); u.aSunTint.value.set(c.c[0], c.c[1], c.c[2]).multiplyScalar(c.i); u.aSunMin.value.set(r.x0, 0, r.z0); u.aSunMax.value.set(r.x1, r.h, r.z1);
      for (let i = 0; i < HOLES; i++) { const h = sun.holes[i]; if (h) u.aHole.value[i].set(...h); else u.aHole.value[i].set(99, 99, 99, 99); }
    }
    u.aHaze.value.w = 5;
  }
  dispose() { this.dust.geometry.dispose(); this.mat.dispose(); }
}
