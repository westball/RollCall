/** Who is where and what they are doing: Ms. Vale, her wrong shadow, and the two friends. Figures live in vale.ts and kids.ts.
 *  Purely visual: reads State, never writes it. */
import * as THREE from 'three';
import { FRIEND_RUN, FRIEND_SEATS } from '../content/friends.ts';
import type { EventBody, State } from '../game/types.ts';
import { friendWindows, rooms } from '../world/level.ts';
import { detailMaterial, type Quality } from './detail.ts';
import { JUNE, Kid, kidMaterial, kidPose, KIT, type KidLook, type KidPose } from './kids.ts';
import { setProbe } from './lit.ts';
import { clamp01, damp, mix, smooth } from './rig.ts';
import { GLOW, UP, valeMap, valePose, ValeRig } from './vale.ts';

export { JUNE, Kid, kidMaterial, kidPose, KIT, SAM, type KidLook, type KidPose } from './kids.ts';
export { valePose, type ValePose } from './vale.ts';
export type { Quality } from './detail.ts';

const WHITE = new THREE.Color(2.4, 2.5, 2.6), a = new THREE.Vector3(), wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));

let glowTex: THREE.Texture | null = null;
/** Soft round falloff used for halos and contact shadows. */
export function softDot(): THREE.Texture {
  if (glowTex) return glowTex;
  const n = 64, d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const r = Math.hypot(x - 31.5, y - 31.5) / 32, v = Math.max(0, 1 - r) ** 2 * 255, i = (y * n + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = v; }
  glowTex = new THREE.DataTexture(d, n, n); glowTex.minFilter = glowTex.magFilter = THREE.LinearFilter; glowTex.needsUpdate = true; return glowTex;
}
const blob = (w: number, o: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: softDot(), color: 0x000000, transparent: true, opacity: o, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); m.position.y = 0.012; return m; };

const introRank = (s: State) => ['taps', 'kitHere', 'juneHere', 'yourTurn', 'samHere', 'fourthRow', 'imitation', 'whisper', 'shadow', 'turn', 'door', 'done'].indexOf(s.phase === 'intro' ? s.intro.step : 'done');

export class TeacherView {
  readonly group = new THREE.Group(); readonly ring = new THREE.PointLight(0x4aa8ff, 0, 7, 1.6);
  private mat: THREE.MeshStandardMaterial; private glow = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }); private vale: ValeRig; private p = valePose();
  private halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: 0x3f9cff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  private shadow = blob(1.5, 0.75); private torn = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.008, 8, 40), new THREE.MeshBasicMaterial({ transparent: true })); private tornT = 9; private tornV = new THREE.Vector3();
  private back = 0; private lastTravel = 0; private lastYaw = 0; private startle = 0; private wall: [number, number] = [0, 0];
  constructor(quality: Quality = 'high') {
    this.mat = detailMaterial({ map: valeMap() }, quality, true); this.vale = new ValeRig(this.mat, this.glow, quality);
    this.vale.rig.group.add(this.halo, this.ring); this.group.add(this.vale.rig.group, this.shadow, this.torn); this.torn.visible = false; this.halo.renderOrder = 3; this.vale.rig.meshes[0].castShadow = true;
  }
  setLight(l: THREE.Color) { setProbe(this.mat, l); }
  onEvent(e: EventBody, s: State) {
    if (e.type === 'anchorBreak') {
      const i = Math.min(2, s.broken.size - 1), n = i === 0 ? 'bandL' : i === 1 ? 'bandR' : 'bandC';
      this.torn.position.copy(this.vale.rig.j(n).mp).applyAxisAngle(UP, this.vale.rig.group.rotation.y).add(this.vale.rig.group.position);
      this.torn.scale.setScalar(n === 'bandC' ? 1.5 : 0.5); this.tornV.set((i - 1) * 0.8, 2.6, 0.7); this.tornT = 0;
    }
    else if (e.type === 'introStep' && e.step === 'turn') this.startle = 1;
    else if (e.type === 'restored') this.sync(s);
  }
  sync(s: State) {
    this.lastTravel = s.teacher.travelled; this.lastYaw = s.teacher.yaw; this.tornT = 9; this.vale.reset();
    const rk = introRank(s), p = this.p; p.unfold = p.open = rk >= 10 ? 1 : 0; p.attend = 1 - p.unfold; p.collapse = s.teacher.mode === 'defeated' ? 1 : 0; p.walk = p.chase = p.reach = p.stun = p.book = p.inspect = p.search = p.alert = p.headYaw = p.headPitch = p.speed = p.turn = p.eyeYaw = p.eyePitch = 0;
    this.bands(s, 1);
  }
  private bands(s: State, k: number) { const n = s.broken.size, B = this.p.bands; B[1] = mix(B[1], n > 0 ? 0 : 1, k); B[2] = mix(B[2], n > 1 ? 0 : 1, k); B[0] = mix(B[0], n > 2 ? 0 : 1, k); }
  /** How far a hand held out to either side would get before it met the room's wall. */
  private walls(s: State, at: { x: number; z: number; yaw: number }) {
    const r = rooms[s.teacher.room]; for (let i = 0; i < 2; i++) { const k = i ? 1 : -1, dx = Math.cos(at.yaw) * k, dz = -Math.sin(at.yaw) * k, tx = Math.abs(dx) < 0.3 ? 99 : ((dx > 0 ? r.x1 : r.x0) - at.x) / dx, tz = Math.abs(dz) < 0.3 ? 99 : ((dz > 0 ? r.z1 : r.z0) - at.z) / dz, d = Math.min(tx, tz) - 0.05; this.wall[i] = d > 0 && d < 2.4 ? d : 0; }
  }
  update(s: State, at: { x: number; z: number; yaw: number }, dt: number, time: number, reducedFlash = false) {
    const T = s.teacher, p = this.p, rk = introRank(s), g = this.vale.rig.group, m = T.mode;
    this.group.visible = m !== 'absent';
    g.position.set(at.x, 0, at.z); g.rotation.y = at.yaw; this.shadow.position.set(at.x, 0.012, at.z); p.t = time;
    // the unfold: two and a half seconds, arms first, face last
    const un = rk < 9 ? 0 : rk === 9 ? smooth(0.15, 1.9, s.intro.t) : 1, op = rk < 9 ? 0 : rk === 9 ? smooth(1.0, 2.1, s.intro.t) : 1;
    p.unfold = rk === 9 ? un : damp(p.unfold, un, 6, dt); p.open = rk === 9 ? op : damp(p.open, op, 6, dt); p.attend = 1 - smooth(0, 0.35, p.unfold);
    let d = T.travelled - this.lastTravel; this.lastTravel = T.travelled; if (d < 0 || d > 1) d = 0;
    const y = wrap(at.yaw - this.lastYaw); this.lastYaw = at.yaw;
    const moving = T.speed > 0.05 || Math.abs(y) > dt * 0.6, st = clamp01(T.speed / 3.8); p.step = damp(p.step, mix(0.5, 1.25, st), 4, dt);
    p.phase += d / (2 * p.step) + (T.speed < 0.05 ? Math.abs(y) * 0.22 : 0); p.walk = damp(p.walk, moving ? 1 : 0, moving ? 9 : 6, dt);
    p.speed = damp(p.speed ?? 0, T.speed, 8, dt); p.turn = dt > 0 ? damp(p.turn ?? 0, y / dt, 8, dt) : 0;
    p.chase = damp(p.chase, m === 'chase' ? 1 : m === 'emerging' ? 0.35 : 0, 5, dt);
    p.alert = damp(p.alert, m === 'investigate' || m === 'emerging' ? 1 : m === 'patrol' ? 0.25 : 0, 4, dt);
    const inspecting = m === 'inspect' && T.speed < 0.05;
    p.search = damp(p.search, m === 'search' ? 1 : 0, 3, dt); p.inspect = damp(p.inspect, inspecting ? 1 : 0, 6, dt); p.book = damp(p.book, m === 'lesson' && T.lesson === 'book' ? 1 : 0, 2.6, dt);
    p.reach = T.reach > 0 ? smooth(0, 1, T.reach / 0.55) : damp(p.reach, s.phase === 'captured' ? 1 : 0, 6, dt);
    p.stun = damp(p.stun, m === 'stunned' ? mix(1, 0.45, clamp01(T.t / 2.5)) : 0, m === 'stunned' ? 30 : 5, dt);
    const gone = m === 'defeated'; p.collapse = gone ? smooth(0, 2.6, T.t) || p.collapse : 0; if (gone && T.t > 2.6) p.collapse = 1; if (gone) { p.chase = damp(p.chase, 0, 8, dt); p.reach = 0; }
    this.mat.userData.uGone.value = smooth(0, 0.62, p.collapse);
    if (p.chase > 0.01) { this.walls(s, at); p.wall = this.wall; }
    // she bends forward to look at you: keep her face in front of the lens, not behind it
    const P = s.player, ex = at.x - P.pos.x, ez = at.z - P.pos.z, far = Math.hypot(ex, ez), room = p.unfold * (1 - p.collapse) * (P.hidden ? 0 : 0.8 + 0.5 * Math.max(p.chase, p.reach)); this.back = damp(this.back, Math.max(0, room - far), 14, dt);
    if (this.back > 0.001) { const bx = far > 0.05 ? ex / far : Math.sin(at.yaw), bz = far > 0.05 ? ez / far : Math.cos(at.yaw); g.position.x += bx * this.back; g.position.z += bz * this.back; this.shadow.position.set(g.position.x, 0.012, g.position.z); }
    this.gaze(s, at, dt, time, rk); this.bands(s, 1 - Math.exp(-14 * dt)); this.vale.pose(p);
    // light: blue, white while immune, guttering while stunned
    this.startle = Math.max(0, this.startle - dt * 0.4);
    const flick = m === 'stunned' ? (reducedFlash ? 0.5 : 0.35 + 0.65 * Math.abs(Math.sin(time * 23) * Math.sin(time * 9))) : 1, white = T.immune > 0 && m !== 'stunned' ? 1 : 0, on = p.open * (1 - smooth(0, 0.6, p.collapse)) * flick;
    this.glow.color.copy(GLOW).lerp(WHITE, white).multiplyScalar(0.25 + 0.75 * flick);
    const h = this.vale.rig.j('ring').mp, hm = this.halo.material as THREE.SpriteMaterial; this.ring.position.copy(h).add(a.set(0, 0.05, -0.5)); this.ring.color.setHex(white ? 0xdfeaff : 0x4aa8ff); this.ring.intensity = on * (1.5 + p.chase * 0.9 + this.startle * 2) * (1 - p.reach * 0.45);
    this.halo.position.copy(h).add(a.set(0, 0, -0.08)); this.halo.scale.setScalar(0.62 + p.reach * 0.3); hm.color.setHex(white ? 0x9fb4d0 : 0x2f7fe0); hm.opacity = on * 0.4; this.halo.visible = on > 0.02;
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - p.collapse * 0.4);
    this.tornT += dt; this.torn.visible = this.tornT < 1.5;
    if (this.torn.visible) { this.tornV.y -= 7 * dt; this.torn.position.addScaledVector(this.tornV, dt); if (this.torn.position.y < 0.03) { this.torn.position.y = 0.03; this.tornV.set(0, 0, 0); } this.torn.rotation.x += dt * 9; const tm = this.torn.material as THREE.MeshBasicMaterial; tm.color.copy(GLOW); tm.opacity = 1 - smooth(0.7, 1.5, this.tornT); }
  }
  /** Where the head points. Once she has found you it does not let go, whatever the body is doing. */
  private gaze(s: State, at: { x: number; z: number; yaw: number }, dt: number, time: number, rk: number) {
    const T = s.teacher, p = this.p, m = T.mode, to = (x: number, z: number) => wrap(Math.atan2(-(x - at.x), -(z - at.z)) - at.yaw), P = s.player, dist = Math.max(0.7, Math.hypot(P.pos.x - at.x, P.pos.z - at.z));
    const locked = rk < 9 ? rk >= 3 : m === 'chase' || m === 'emerging' || T.reach > 0 || T.canSee || T.recog > 0.35 || s.phase === 'captured';
    let yaw = p.search * Math.sin(time * 1.25) * 1.15 + (m === 'patrol' ? 0.5 * Math.sin(time * 0.55) : 0) + (m === 'lesson' && T.lesson === 'call' ? 0.5 * Math.sin(time * 0.8) : 0), pitch = 0;
    if (rk < 3) { const c = rk === 1 ? FRIEND_SEATS.kit : rk === 2 ? FRIEND_SEATS.june : null; yaw = c ? to(c.x, c.z) : 0; pitch = c ? -0.12 : -0.3; } // reading, then looking up at the name she called
    else if (locked && p.book < 0.5) { yaw = to(P.pos.x, P.pos.z); pitch = Math.atan2(P.eye - mix(1.6, 2.02 - 0.42 * p.chase, p.unfold), dist); }
    if (p.book > 0.5) pitch = -0.35;
    const lim = mix(1.0, 1.75, p.unfold), want = THREE.MathUtils.clamp(yaw, -lim, lim); p.headYaw = damp(p.headYaw, rk >= 6 && rk < 9 ? want * 0.35 : want, locked && rk >= 9 ? 9 : 4, dt); p.headPitch = damp(p.headPitch, THREE.MathUtils.clamp(pitch, -0.55, 0.5), 5, dt); // before she turns, only her eyes follow
    p.eyeYaw = damp(p.eyeYaw ?? 0, THREE.MathUtils.clamp(yaw - p.headYaw, -0.5, 0.5), 14, dt); p.eyePitch = damp(p.eyePitch ?? 0, THREE.MathUtils.clamp(pitch - p.headPitch, -0.3, 0.3), 14, dt); p.stare = rk >= 5 ? 1 : 0;
  }
  dispose() { this.vale.dispose(); this.mat.dispose(); this.glow.dispose(); for (const m of [this.shadow, this.torn]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.halo.material.dispose(); }
}

/** The shadow on the board. It copies her until it decides not to. */
export class BoardShadow {
  readonly group = new THREE.Group(); private mat = new THREE.MeshBasicMaterial({ color: 0x07100c, side: THREE.DoubleSide, fog: false }); private v: ValeRig; private p = valePose(); private title = false; private k = 0;
  constructor(quality: Quality = 'high') { this.v = new ValeRig(this.mat, null, quality); this.group.add(this.v.rig.group); this.group.position.set(3.7, 0.12, 0.115); this.group.scale.set(1.36, 1.36, 0.02); for (const m of this.v.rig.meshes) m.frustumCulled = false; }
  setTitle(on: boolean) { this.title = on; }
  sync(s: State) { this.k = introRank(s) >= 9 ? 1 : 0; this.v.reset(); }
  update(s: State, dt: number, time: number) {
    const rk = introRank(s), p = this.p; this.group.visible = this.title || rk < 10;
    if (!this.group.visible) return;
    this.k = this.title ? 0.5 + 0.5 * Math.sin(time * 0.33 - 1.2) : rk < 8 ? 0 : rk === 8 ? smooth(0.2, 2.6, s.intro.t) : 1;
    p.t = time * 0.9; p.unfold = this.k; p.open = 0; p.attend = 1 - smooth(0, 0.3, this.k); p.search = this.k * 0.55; p.headYaw = 0; p.alert = 0;
    // turned three-quarters so arms and profile read as a silhouette
    this.v.rig.group.rotation.y = mix(-0.75, -0.25, this.k); this.v.pose(p); void dt;
  }
  dispose() { this.v.dispose(); this.mat.dispose(); }
}

/** Once, as the player first enters the gym, something tall crosses the far wall. */
export class GymSilhouette {
  readonly group = new THREE.Group(); private mat = new THREE.MeshBasicMaterial({ color: 0x040407, transparent: true, opacity: 0.85, depthWrite: true }); private v: ValeRig; private p = valePose(); private t = -1; private used = false;
  constructor(quality: Quality = 'high') { this.v = new ValeRig(this.mat, null, quality); this.group.add(this.v.rig.group); this.group.scale.set(1.9, 1.9, 0.02); this.group.position.set(24, 0, 39.93); this.group.visible = false; Object.assign(this.p, { unfold: 1, attend: 0, walk: 1, alert: 0.7, step: 0.65 }); this.v.rig.group.rotation.y = Math.PI / 2; for (const m of this.v.rig.meshes) m.frustumCulled = false; }
  sync(s: State) { this.t = -1; this.group.visible = false; this.used = s.broken.size > 0 || s.facts.has('defeated'); }
  update(s: State, dt: number, time: number) {
    if (this.t < 0) { if (!this.used && s.facts.has('lockBroken') && s.player.room === 'gym') { this.used = true; this.t = 0; this.v.reset(); } return; }
    this.t += dt; const L = 6.5; this.group.visible = this.t < L; if (!this.group.visible) { this.t = -1; return; }
    this.group.position.x = 28 - this.t * 2.4; this.p.phase = this.t * 2.4 / 1.9 / (2 * this.p.step); this.p.t = time; this.mat.opacity = 0.85 * smooth(0, 1, this.t) * (1 - smooth(L - 1, L, this.t)); this.v.pose(this.p);
  }
  dispose() { this.v.dispose(); this.mat.dispose(); }
}

/* ---------------------------------------------------------------- Friends ---- */
const EXIT_SPOTS = { kit: { x: 19.1, z: 42.1 }, june: { x: 23.0, z: 41.9 } };
class Friend {
  kid: Kid; mat: THREE.MeshStandardMaterial; p: KidPose; path: number[][]; run = -1; dist = 0; len = 0; tapT = 9; win = -1; root = new THREE.Group(); shade = blob(0.8, 0.55); yaw = 0; reunite = -1;
  constructor(readonly who: 'kit' | 'june', look: KidLook, quality: Quality) { this.mat = kidMaterial(look, quality); this.kid = new Kid(look, this.mat, quality); this.p = kidPose(who === 'kit' ? 1 : 2); this.path = FRIEND_RUN[who]; for (let i = 1; i < this.path.length; i++) this.len += Math.hypot(this.path[i][0] - this.path[i - 1][0], this.path[i][1] - this.path[i - 1][1]); this.root.add(this.kid.group, this.shade); }
  at(d: number, out: THREE.Vector3) {
    for (let i = 1; i < this.path.length; i++) { const [x0, z0] = this.path[i - 1], [x1, z1] = this.path[i], l = Math.hypot(x1 - x0, z1 - z0); if (d <= l || i === this.path.length - 1) { const k = Math.min(1, d / l); return out.set(mix(x0, x1, k), 0, mix(z0, z1, k)); } d -= l; }
    return out;
  }
}
export class FriendsView {
  readonly group = new THREE.Group(); private f: Friend[]; private q = new THREE.Vector3(); private q2 = new THREE.Vector3();
  constructor(quality: Quality = 'high') { this.f = [new Friend('kit', KIT, quality), new Friend('june', JUNE, quality)]; for (const f of this.f) this.group.add(f.root); }
  setLight(l: THREE.Color) { for (const f of this.f) setProbe(f.mat, l); }
  sync(s: State) { for (const f of this.f) { f.run = -1; f.dist = 0; f.win = -1; f.tapT = 9; f.reunite = s.facts.has('defeated') ? 9 : -1; f.root.visible = s.phase === 'intro' || f.reunite > 0; Object.assign(f.p, kidPose(f.p.seed), { sit: s.phase === 'intro' ? 1 : 0, fear: 0, joy: 0, talk: 0 }); } }
  onEvent(e: EventBody, s: State) {
    const [kit, june] = this.f;
    if (e.type === 'taps' && s.phase === 'intro') { kit.tapT = 0; june.tapT = -1.1; }
    if (e.type === 'introStep' && e.step === 'taps') { kit.tapT = -0.3; june.tapT = -1.4; }
    if (e.type === 'friendsRun') { for (const f of this.f) if (f.run < 0) { f.run = 0; f.dist = 0; } }
    if (e.type === 'friendsSealed') for (const f of this.f) if (f.run >= 0) { f.dist = f.len; }
    if (e.type === 'friendWindow') this.f[e.who === 'kit' ? 0 : 1].win = 0;
    if (e.type === 'fact' && e.fact === 'defeated') for (const f of this.f) f.reunite = 0;
    if (e.type === 'restored') this.sync(s);
  }
  update(s: State, dt: number, time: number) {
    for (const f of this.f) {
      const p = f.p, g = f.root, kit = f.who === 'kit', feel = (fear: number, joy: number, talk = 0) => { p.fear = damp(p.fear ?? 0, fear, 6, dt); p.joy = damp(p.joy ?? 0, joy, 4, dt); p.talk = damp(p.talk ?? 0, talk, 14, dt); }; p.t = time; f.shade.visible = true; p.push = 0; p.wave = damp(p.wave, 0, 6, dt);
      if (f.reunite >= 0) { // they step in from the service door at the end of the vestibule
        f.reunite += dt; const e = EXIT_SPOTS[f.who], k = smooth(0.4, 2.2, f.reunite), x0 = kit ? 18.3 : 23.7, ox = g.position.x, oz = g.position.z; g.visible = f.reunite > 0.3;
        g.position.set(mix(x0, e.x, k), 0, mix(43.4, e.z, k)); const going = k > 0 && k < 1, step = Math.hypot(g.position.x - ox, g.position.z - oz); p.sit = 0; p.walk = going ? damp(p.walk, 1, 10, dt) : damp(p.walk, 0, 8, dt); p.run = 0; p.step = 0.4; if (going && step < 0.3) p.phase += step / (2 * p.step);
        a.set(s.player.pos.x - g.position.x, 0, s.player.pos.z - g.position.z); const want = k < 0.9 ? Math.atan2(-(e.x - x0), -(e.z - 43.4)) : Math.atan2(-a.x, -a.z); f.yaw = f.reunite - dt <= 0 ? want : f.yaw + wrap(want - f.yaw) * (1 - Math.exp(-6 * dt)); g.rotation.y = f.yaw; p.startle = 0; p.lookYaw = damp(p.lookYaw, 0, 5, dt); p.lookPitch = damp(p.lookPitch, 0.08, 5, dt); if (k >= 1) p.wave = damp(p.wave, f.reunite < 7 ? 1 : 0, 7, dt); feel(k < 0.6 ? 0.35 : 0, k < 0.6 ? 0 : 1); f.kid.pose(p); continue;
      }
      if (f.win >= 0) { // a face and a hand at the glass, then gone
        f.win += dt; const w = friendWindows[f.who], L = 6, k = smooth(0, 0.5, f.win) * (1 - smooth(L - 0.6, L, f.win)); g.visible = f.win < L; if (!g.visible) f.win = -1; f.shade.visible = false;
        g.position.set(w.x + (w.wall === 'e' ? 0.55 : 0), mix(-1.1, 0.42, k), w.z + (w.wall === 'n' ? -0.55 : 0)); g.rotation.y = w.wall === 'n' ? Math.PI : Math.PI / 2;
        Object.assign(p, { sit: 0, walk: 0, run: 0, startle: 0, lookYaw: 0, lookPitch: -0.1 }); p.push = 1 - smooth(1.2, 1.6, f.win); p.wave = smooth(2, 2.5, f.win); feel(0.6, 0, f.win > 2 && f.win < 4 ? 0.7 : 0); f.kid.pose(p); continue;
      }
      if (f.run >= 0) {
        f.run += dt; const go = f.run - (kit ? 0.45 : 0); let v = clamp01(go * 2.2) * 5.2;
        if (!kit && f.dist > 3.0 && f.dist < 3.5) v = 2.4; // June throws the door open
        f.dist = Math.min(f.len, f.dist + v * dt); g.visible = f.dist < f.len; f.at(f.dist, this.q); f.at(Math.min(f.len, f.dist + 0.35), this.q2);
        g.position.copy(this.q); f.yaw += wrap(Math.atan2(-(this.q2.x - this.q.x), -(this.q2.z - this.q.z)) - f.yaw) * (1 - Math.exp(-12 * dt)); g.rotation.y = f.yaw;
        p.sit = damp(p.sit, 0, 12, dt); p.walk = p.run = clamp01(v / 4); p.step = 0.8; p.phase += v * dt / (2 * p.step); p.startle = Math.max(0, 1 - f.run * 2.5); p.push = !kit ? smooth(2.3, 2.9, f.dist) * (1 - smooth(3.4, 4, f.dist)) : 0; p.lookPitch = 0; p.lookYaw = kit ? 0.5 * Math.sin(f.run * 5) * clamp01(f.run) : 0;
        feel(1, 0); f.kid.pose(p); continue;
      }
      if (s.phase !== 'intro') { g.visible = false; continue; }
      const seat = FRIEND_SEATS[f.who], step = s.intro.step, rk = introRank(s); g.visible = true; g.position.set(seat.x, 0, seat.z); f.yaw = damp(f.yaw, 0, 8, dt); g.rotation.y = f.yaw;
      f.tapT += dt; const tk = f.tapT, hit = (x: number) => Math.max(0, 1 - Math.abs(tk - x) / 0.12); p.tap = Math.max(hit(0.05), hit(0.33)); p.sit = 1; p.walk = p.run = 0;
      const toward = kit ? (step === 'taps' ? -1.0 : rk >= 8 ? 0.15 : -0.1) : (step === 'whisper' ? 1.15 : step === 'taps' ? 1.0 : rk >= 8 ? 0.35 : 0.05), named = step === (kit ? 'kitHere' : 'juneHere');
      p.lookYaw = damp(p.lookYaw, toward, 5, dt); p.lookPitch = damp(p.lookPitch, named ? 0.12 : rk < 7 ? -0.08 : 0.06, 5, dt); p.startle = damp(p.startle, step === 'turn' || step === 'door' ? 1 : 0, 7, dt);
      feel(rk >= 9 ? 1 : rk >= 7 ? 0.6 : rk >= 5 ? 0.25 : 0, step === 'taps' ? 0.45 : 0, (named && s.intro.t < 0.5) || (!kit && step === 'whisper' && s.intro.t < 2) ? 0.8 : 0); f.kid.pose(p);
    }
  }
  dispose() { for (const f of this.f) { f.kid.dispose(); f.mat.dispose(); f.shade.geometry.dispose(); (f.shade.material as THREE.Material).dispose(); } }
}
