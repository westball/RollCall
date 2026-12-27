/** Owns the renderer and every scene object. Draws whatever the simulation state says. */
import * as THREE from 'three';
import { T } from '../content/tuning.ts';
import type { GameEvent, RoomId, State, Vec3 } from '../game/types.ts';
import type { Goal } from '../game/goals.ts';
import type { Quality, Settings } from '../ui/settings.ts';
import { roomAt, roomList, rooms } from '../world/level.ts';
import { Atmosphere } from './atmosphere.ts';
import { bakery, type BakeLight, type Baker } from './build.ts';
import { BoardShadow, FriendsView, GymSilhouette, TeacherView } from './characters.ts';
import { Fx } from './fx.ts';
import { Guide } from './guide.ts';
import { bindRoom, keyShadow, LIT, roomEnv } from './lit.ts';
import { Outro } from './outro.ts';
import { newLook, Post, type Look } from './post.ts';
import { SchoolView } from './school.ts';
import { ViewModel } from './viewmodel.ts';

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const turn = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
interface Snap { x: number; z: number; eye: number; tx: number; tz: number; tyaw: number }
const snapOf = (s: State): Snap => ({ x: s.player.pos.x, z: s.player.pos.z, eye: s.player.eye, tx: s.teacher.pos.x, tz: s.teacher.pos.z, tyaw: s.teacher.yaw });

/** What this machine can carry, judged from the name of its graphics card. */
export function detectQuality(): Quality {
  try {
    const g = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }), x = g?.getExtension('WEBGL_debug_renderer_info');
    const name = String(g && x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : g?.getParameter(g.RENDERER) ?? ''); g?.getExtension('WEBGL_lose_context')?.loseContext();
    if (/swiftshader|llvmpipe|softpipe|basic render|software/i.test(name)) return 'low';
    if (/nvidia|geforce|\b[rg]tx\b|quadro|radeon (rx|pro)|\brx \d{4}|\barc(\(tm\))? [ab]\d|apple m\d/i.test(name)) return 'high';
  } catch { /* fall through */ }
  return 'standard';
}
/** Internal resolution steps. Dropping is quick, climbing is slow, and a step that failed is not tried again. */
const SCALES = [1, 0.87, 0.75, 0.64, 0.54, 0.45];
const CAP: Record<Quality, [number, number]> = { low: [1280, 720], standard: [1920, 1080], high: [2560, 1600] };
/** Where each room's reflection is captured from. */
const EYE: Partial<Record<RoomId, [number, number, number]>> = { library: [19, 1.5, 5.2], science: [21, 1.6, 20.6], gym: [20.5, 2.3, 31.5], class104: [5.4, 1.5, 5.6] };
const FAR = new THREE.Vector3(-99, 0, -99);

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.03, 70);
  readonly outro: Outro;
  private scene = new THREE.Scene();
  private school: SchoolView;
  private teacher: TeacherView; private board: BoardShadow; private silhouette: GymSilhouette;
  private friends: FriendsView; private hands: ViewModel; private fx: Fx; private guide = new Guide();
  private flash = new THREE.SpotLight('#fff1d6', 0, 22, 0.44, 0.65, 1.05);
  private prev: Snap; private time = 0; private bob = 0;
  private slide = new THREE.Vector3(); private slideT = 1; // eases the eye in and out of cabinets
  private light = new THREE.Color(); private muzzle = new THREE.Vector3();
  /** Decided once per page load: shadows, reflections and texture sizes are built for it. Resolution follows frame time. */
  readonly quality: Quality;
  /** ms = average time between frames; scale = internal resolution against the canvas. */
  frame = { calls: 0, triangles: 0, ms: 0, scale: 1 };
  private air: Atmosphere | null = null; private post: Post | null = null; private baker: Baker;
  private look: Look = newLook(); private goal: Look = newLook();
  // the lamp that throws the creature's shadow
  private keyCam = new THREE.PerspectiveCamera(60, 1, 0.3, 16); private keyMap: THREE.WebGLRenderTarget | null = null; private keyScene = new THREE.Scene(); private keyMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  private casts: { from: THREE.Mesh; to: THREE.Mesh; root: THREE.Object3D }[] = []; private key: BakeLight | null = null; private keyK = 0;
  // reflections: captured room by room, one cube face per frame, into a spare that is swapped in whole
  private cubes = new Map<RoomId, THREE.WebGLCubeRenderTarget>(); private spare: THREE.WebGLCubeRenderTarget | null = null; private cubeCam: THREE.CubeCamera | null = null; private stale: RoomId[] = []; private face = 0;
  private last = 0; private slow = 0; private quick = 0; private step = 0; private floor = 0; private stepAt = 0; private tone = { near: 0, hunt: 0 };
  private dir = new THREE.Vector3(); private p2 = new THREE.Vector3(); private ringAt = new THREE.Vector3(); private roomK = Object.fromEntries(roomList.map(r => [r.id, 1])) as Record<RoomId, number>;

  warmMs = { shaders: 0, reflections: 0, uploads: 0 };

  constructor(canvas: HTMLCanvasElement, settings: Settings, state: State) {
    const q = this.quality = settings.graphics === 'auto' ? detectQuality() : settings.graphics, full = q !== 'low';
    LIT.level = full ? 1 : 0;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !full, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = full;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.info.autoReset = false;
    this.camera.rotation.order = 'YXZ';
    this.scene.background = new THREE.Color('#05070a'); this.scene.fog = new THREE.FogExp2('#0a0d10', full ? 0.012 : 0.018);
    this.school = new SchoolView({ quality: q });
    this.teacher = new TeacherView(q); this.board = new BoardShadow(q); this.silhouette = new GymSilhouette(q); this.friends = new FriendsView(q);
    this.hands = new ViewModel(q); this.fx = new Fx(q); this.outro = new Outro(q);
    this.baker = bakery.current!;
    this.flash.castShadow = full; this.flash.map = flashCookie();
    this.flash.shadow.mapSize.setScalar(q === 'high' ? 2048 : 1024); this.flash.shadow.camera.near = 0.15; this.flash.shadow.bias = -0.0012; this.flash.shadow.normalBias = 0.02; this.flash.shadow.radius = 2.5;
    if (full) this.school.group.traverse(o => {
      const m = o as THREE.Mesh; if (!m.isMesh || (m.material as THREE.Material).transparent || !(m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
      m.castShadow = m.receiveShadow = true;
    });
    // the light hangs off the camera, a little right and low, so its shadows are visible to the eye
    this.flash.position.set(0.24, -0.22, 0); this.flash.target.position.set(0, -0.03, -6);
    this.camera.add(this.flash, this.flash.target, this.hands.group);
    this.hands.group.scale.setScalar(0.86);
    this.scene.add(this.camera, this.school.group, this.teacher.group, this.board.group, this.silhouette.group, this.friends.group, this.fx.group, this.guide.group);
    this.prev = snapOf(state);
    if (full) {
      this.air = new Atmosphere(q === 'high' ? 420 : 220); this.scene.add(this.air.dust);
      this.post = new Post(q, this.air);
      this.keyMap = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: true, generateMipmaps: false }); this.keyMap.depthTexture = new THREE.DepthTexture(1024, 1024, THREE.UnsignedIntType);
      keyShadow.uKeyMap.value = this.keyMap.depthTexture; keyShadow.uKeyZ.value.set(this.keyCam.near, this.keyCam.far);
      this.keyScene.matrixWorldAutoUpdate = false;
      for (const root of [this.teacher.group, this.friends.group]) root.traverse(o => { if ((o as THREE.Mesh).isMesh && o.castShadow) this.shadowTwin(o as THREE.Mesh, root); });
      linearShaders(this.scene, this.air.dust);
      this.cubeCam = new THREE.CubeCamera(0.05, 40, this.newCube()); this.cubeCam.coordinateSystem = this.renderer.coordinateSystem; this.cubeCam.updateCoordinateSystem(); this.spare = this.newCube();
      this.baker.onRoom = r => { if (!this.stale.includes(r)) this.stale.push(r); else if (this.stale[0] === r) this.face = 0; };
    }
    this.apply(settings); this.sync(state);
  }
  private newCube() { return new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); }
  /** A depth-only copy that follows a mesh, so the shadow pass never disturbs the main scene's lights or programs. */
  private shadowTwin(from: THREE.Mesh, root: THREE.Object3D) {
    const k = from as THREE.SkinnedMesh; let to: THREE.Mesh;
    if (k.isSkinnedMesh) { const t = new THREE.SkinnedMesh(k.geometry, this.keyMat); t.bind(k.skeleton, k.bindMatrix); to = t; } else to = new THREE.Mesh(from.geometry, this.keyMat);
    to.matrixAutoUpdate = to.matrixWorldAutoUpdate = false; to.frustumCulled = false; this.keyScene.add(to); this.casts.push({ from, to, root });
  }

  apply(s: Settings) {
    this.school.reducedFlash = s.reducedFlash;
    this.renderer.toneMappingExposure = 1.15 * s.brightness;
    this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight, [mw, mh] = CAP[this.quality];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mw / w, mh / h) * (this.post ? 1 : SCALES[this.step]));
    this.renderer.setSize(w, h, false);
    this.post?.resize(this.renderer.domElement.width, this.renderer.domElement.height, SCALES[this.step]); this.frame.scale = SCALES[this.step];
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.outro.resize(w / h);
  }
  /** Snap everything to the state: new game, continue, retry, title. */
  sync(s: State) {
    this.prev = snapOf(s); this.slideT = 1; this.key = null; this.keyK = 0; this.air?.reset();
    this.school.sync(s); this.baker.advance(Infinity); // nothing is on screen yet: finish the light before showing it
    this.teacher.sync(s); this.board.sync(s); this.silhouette.sync(s); this.friends.sync(s); this.fx.reset(); this.guide.sync(s);
  }
  setTitle(on: boolean) { this.board.setTitle(on); }
  /** Call before each simulation tick. */
  mark(s: State) { this.prev = snapOf(s); }
  onEvent(e: GameEvent, s: State) {
    if (e.type === 'restored') this.sync(s);
    if (e.type === 'locker') { this.slide.set(this.prev.x - s.player.pos.x, 0, this.prev.z - s.player.pos.z); this.slideT = 0; this.prev.x = s.player.pos.x; this.prev.z = s.player.pos.z; }
    this.school.onEvent(e, s); this.teacher.onEvent(e, s); this.friends.onEvent(e, s); this.hands.onEvent(e);
    if (e.type === 'echo' || e.type === 'pulse') this.hands.muzzle(this.muzzle);
    this.fx.onEvent(e, s, this.muzzle);
  }

  /** alpha = fraction of the next tick already elapsed. view = live look angles; title = drifting camera. */
  draw(s: State, alpha: number, dt: number, view: { yaw: number; pitch: number }, o: { title: boolean; settings: Settings; goal?: Goal | null }) {
    this.time += dt;
    const p = s.player, q = this.prev, cam = this.camera;
    const at = { x: lerp(q.tx, s.teacher.pos.x, alpha), z: lerp(q.tz, s.teacher.pos.z, alpha), yaw: turn(q.tyaw, s.teacher.yaw, alpha) };
    this.bob += p.speed * dt * (Math.PI / T.noise.stride);
    if (o.title) {
      const k = o.settings.reducedMotion ? 0 : this.time;
      cam.position.set(4.7 + Math.sin(k * 0.11) * 0.25, 1.5 + Math.sin(k * 0.17) * 0.05, 7.1 + Math.sin(k * 0.07) * 0.3);
      cam.rotation.set(0.04, 0.42 + Math.sin(k * 0.09) * 0.02, 0);
    } else {
      this.slideT = Math.min(1, this.slideT + dt / 0.32);
      const u = 1 - (this.slideT * this.slideT * (3 - 2 * this.slideT)), sway = o.settings.reducedMotion || p.hidden ? 0 : Math.min(1, p.speed / 2.6);
      cam.position.set(lerp(q.x, p.pos.x, alpha) + this.slide.x * u, lerp(q.eye, p.eye, alpha) - Math.abs(Math.sin(this.bob)) * 0.028 * sway, lerp(q.z, p.pos.z, alpha) + this.slide.z * u);
      cam.rotation.set(view.pitch, view.yaw, 0);
    }
    this.flash.intensity = p.light && !o.title ? 105 : 0;
    this.relight(s, cam.position);
    this.school.update(s, this.time, dt, cam.position);
    this.teacher.update(s, at, dt, this.time, o.settings.reducedFlash);
    this.board.update(s, dt, this.time); this.silhouette.update(s, dt, this.time); this.friends.update(s, dt, this.time);
    this.teacher.setLight(this.probe({ x: at.x, y: 1.4, z: at.z }));
    this.friends.setLight(this.probe(s.phase === 'intro' ? { x: 5, y: 1.2, z: 5 } : s.facts.has('defeated') ? { x: 21, y: 1.4, z: 42 } : { x: 11.5, y: 1.3, z: 9 }));
    this.hands.setLight(this.probe(cam.position)); this.hands.group.visible = !o.title; if (!o.title) this.hands.update(s, dt, this.time, this.bob);
    cam.updateMatrixWorld(); this.fx.update(dt, cam);
    this.guide.level = o.settings.objectiveHelp; this.guide.update(s, o.title ? null : o.goal ?? null, dt, this.time, cam.position, o.settings.reducedMotion);
    this.renderer.info.reset(); this.renderer.shadowMap.needsUpdate = this.flash.intensity > 0;
    if (this.post) {
      this.castKey(s, at, dt); this.grade(s, at, dt, o); cam.getWorldDirection(this.dir); this.flash.getWorldPosition(this.p2); this.teacher.ring.getWorldPosition(this.ringAt);
      this.air!.update({ baker: this.baker, state: s, cam: cam.position, look: this.dir, dt, time: this.time, px: this.renderer.domElement.height * SCALES[this.step], flash: { pos: this.p2, dir: this.dir, k: this.flash.intensity > 0 ? 1 : 0 }, ring: { pos: this.ringAt, k: this.teacher.group.visible ? this.teacher.ring.intensity * 0.35 : 0 }, level: this.roomK });
      this.post.render(this.renderer, this.scene, cam, this.look, o.settings.reducedMotion ? 0 : this.time);
    } else this.renderer.render(this.scene, cam);
    this.frame.calls = this.renderer.info.render.calls; this.frame.triangles = this.renderer.info.render.triangles;
    this.pace(dt);
  }
  drawOutro(dt: number) {
    this.outro.update(dt); this.renderer.info.reset(); this.time += dt;
    if (!this.post) { this.renderer.render(this.outro.scene, this.outro.camera); return; }
    const k = this.goal; Object.assign(k, { exposure: this.renderer.toneMappingExposure, saturation: 0.95, contrast: 1.08, vignette: 0.38, fringe: 0, grain: 0.03, air: 0, bloom: 1.2 }); k.tint.setRGB(0.98, 1, 1.04); k.shade.setRGB(0.004, 0.006, 0.014);
    this.post.render(this.renderer, this.outro.scene, this.outro.camera, k, this.time);
  }

  /** Light that has to be redone after a fact changed: a little per frame, nearest room first, then its reflections. */
  private relight(s: State, eye: THREE.Vector3) {
    if (this.baker.busy) { this.baker.focus = roomAt(eye); this.baker.advance(this.quality === 'low' ? 5 : 7); return; }
    const id = this.stale[0]; if (!id || !this.spare) return;
    this.school.update(s, this.time, 0, FAR); this.shootFace(id, this.face, this.spare); // everything visible; the real update that follows culls again
    if (++this.face < 6) return;
    this.face = 0; this.stale.shift(); this.swap(id);
  }
  private shootFace(id: RoomId, face: number, rt: THREE.WebGLCubeRenderTarget) {
    const r = rooms[id], [x, y, z] = EYE[id] ?? [(r.x0 + r.x1) / 2, 1.5, (r.z0 + r.z1) / 2], c = this.cubeCam!; c.position.set(x, y, z); c.updateMatrixWorld(true);
    const hide = [this.teacher.group, this.friends.group, this.silhouette.group, this.fx.group, this.guide.group, this.hands.group, this.air!.dust, this.board.group], was = hide.map(h => h.visible); for (const h of hide) h.visible = false;
    const light = this.flash.intensity, shadows = this.renderer.shadowMap.needsUpdate, k = keyShadow.uKey.value.w; this.flash.intensity = 0; this.renderer.shadowMap.needsUpdate = false; keyShadow.uKey.value.w = 0;
    rt.texture.generateMipmaps = face === 5; this.renderer.setRenderTarget(rt, face); this.renderer.render(this.scene, c.children[face] as THREE.PerspectiveCamera); this.renderer.setRenderTarget(null);
    this.flash.intensity = light; this.renderer.shadowMap.needsUpdate = shadows; keyShadow.uKey.value.w = k; hide.forEach((h, i) => { h.visible = was[i]; });
  }
  private swap(id: RoomId) {
    const r = rooms[id], [x, y, z] = EYE[id] ?? [(r.x0 + r.x1) / 2, 1.5, (r.z0 + r.z1) / 2], old = this.cubes.get(id), e = roomEnv[id];
    this.cubes.set(id, this.spare!); e.tex.value = this.spare!.texture; e.pos.value.set(x, y, z); e.k.value = 1.5; this.spare = old ?? (this.cubes.size < roomList.length + 1 ? this.newCube() : null);
    if (id === 'gym') this.school.group.traverse(o => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m?.userData?.actor) bindRoom(m, 'gym'); });
  }
  /** Depth from the lamp nearest the creature. The baked light it would have received is taken away where she stands in front of it. */
  private castKey(s: State, at: { x: number; z: number }, dt: number) {
    const t = this.friendsOut(s) ? { x: 21, z: 42 } : at, id = roomAt(t), key = keyShadow.uKey.value; let share = 0;
    if (id) {
      const all = this.baker.lampsAt(id, t.x, 1.3, t.z), high = all.filter(l => l.l.sun || l.l.p[1] > 1.9), best = high[0], held = high.find(l => l.l === this.key);
      const want = held && best && held.k > best.k * 0.72 ? held : best;
      if (want) { const sum = all.reduce((n, l) => n + l.k, 0.07); share = Math.min(0.95, 1.6 * want.k / sum); if (want.l !== this.key) { share = 0; if (this.keyK < 0.04) this.key = want.l; } }
    }
    this.keyK = dt === 0 && share ? share : THREE.MathUtils.damp(this.keyK, share, 7, dt); key.w = this.keyK; if (!this.key || this.keyK < 0.01) { key.w = 0; return; }
    const l = this.key, c = this.keyCam;
    if (l.sun) c.position.set(t.x + l.sun.dir[0] * 9, 1.1 + l.sun.dir[1] * 9, t.z + l.sun.dir[2] * 9); else c.position.set(l.p[0], Math.max(3.25, l.p[1]), l.p[2]);
    c.up.set(0, 1, 0); if (Math.hypot(c.position.x - t.x, c.position.z - t.z) < 0.4) c.up.set(0, 0, 1);
    c.lookAt(t.x, 1.15, t.z); const d = c.position.distanceTo(this.p2.set(t.x, 1.15, t.z)); c.fov = Math.min(112, 2 * Math.atan(1.9 / Math.max(0.6, d - 0.7)) * 57.3); c.updateProjectionMatrix(); c.updateMatrixWorld();
    key.x = c.position.x; key.y = c.position.y; key.z = c.position.z;
    for (const { from, to, root } of this.casts) {
      let on = root.visible; for (let o: THREE.Object3D | null = from; o && on; o = o === root ? null : o.parent) on = o.visible; to.visible = on; if (!on) continue;
      if (root === this.friends.group) root.updateMatrixWorld(); else from.updateWorldMatrix(true, false);
      to.matrixWorld.copy(from.matrixWorld); const k = to as THREE.SkinnedMesh; if (k.isSkinnedMesh) k.bindMatrixInverse.copy(k.bindMode === 'detached' ? k.bindMatrix : k.matrixWorld).invert();
    }
    this.teacher.group.updateMatrixWorld();
    this.renderer.setRenderTarget(this.keyMap); this.renderer.clear(); this.renderer.render(this.keyScene, c); this.renderer.setRenderTarget(null);
    keyShadow.uKeyMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  }
  private friendsOut(s: State) { return s.facts.has('defeated'); }
  /** Colour and lens mood: warm detention, cold hunt, amber gym. Eased, never cut. */
  private grade(s: State, at: { x: number; z: number }, dt: number, o: { title: boolean; settings: Settings }) {
    const g = this.goal, k = this.look, p = s.player, T0 = s.teacher.mode, room = p.room, active = s.phase === 'play' && T0 !== 'defeated' && T0 !== 'absent';
    const near = active ? THREE.MathUtils.clamp(1 - (Math.hypot(at.x - p.pos.x, at.z - p.pos.z) - 1.5) / 8, 0, 1) : 0, hunt = active && (T0 === 'chase' || s.teacher.reach > 0) ? 1 : 0;
    this.tone.near = THREE.MathUtils.damp(this.tone.near, near, 3, dt); this.tone.hunt = THREE.MathUtils.damp(this.tone.hunt, hunt, 4, dt); const n = this.tone.near, h = this.tone.hunt;
    const warm = o.title || s.phase === 'intro' || room === 'class104', gym = room === 'gym';
    if (warm) { g.tint.setRGB(1.05, 1, 0.92); g.shade.setRGB(0.012, 0.007, 0.002); } else if (gym) { g.tint.setRGB(1.06, 0.995, 0.9); g.shade.setRGB(0.008, 0.006, 0.014); } else if (room === 'library' || room === 'av') { g.tint.setRGB(1.02, 1, 0.95); g.shade.setRGB(0.004, 0.009, 0.012); } else { g.tint.setRGB(0.95, 1, 1.05); g.shade.setRGB(0.002, 0.008, 0.016); }
    g.tint.r *= 1 - 0.05 * h; g.tint.b *= 1 + 0.05 * h; g.exposure = this.renderer.toneMappingExposure; g.saturation = 0.93 - 0.14 * h; g.contrast = 1.1 + 0.08 * h;
    if (this.friendsOut(s)) { g.tint.setRGB(1.16, 0.92, 1.03); g.saturation = 0.7; g.exposure *= 0.78; } // it is over: the exit light turns gentle
    g.vignette = 0.3 + 0.22 * n + 0.1 * h + (p.hidden ? 0.12 : 0); g.fringe = o.settings.reducedMotion || o.settings.reducedFlash ? 0 : 0.011 * h; g.grain = o.settings.reducedMotion ? 0.02 : 0.034 + 0.02 * n; g.air = 1; g.bloom = 1;
    const e = dt === 0 || this.time < 0.2 ? 1 : 1 - Math.exp(-2.6 * dt); k.tint.lerp(g.tint, e); k.shade.lerp(g.shade, e); for (const f of ['exposure', 'saturation', 'contrast', 'vignette', 'fringe', 'grain', 'air', 'bloom'] as const) k[f] += (g[f] - k[f]) * e;
  }
  /** Follow the frame time with internal resolution. Two seconds of slow frames drop a step; long steady stretches win one back. */
  private pace(dt: number) {
    const now = performance.now(), ms = now - this.last; this.last = now; if (dt === 0 || ms > 200 || ms <= 0) { this.slow = this.quick = 0; return; }
    this.frame.ms = this.frame.ms ? this.frame.ms * 0.95 + ms * 0.05 : ms;
    const limit = this.quality === 'low' ? 30 : 20.5; if (this.frame.ms > limit) { this.slow += ms; this.quick = 0; } else if (this.frame.ms < limit * 0.84) { this.quick += ms; this.slow = Math.max(0, this.slow - ms); }
    if (this.slow > 2000 && this.step < SCALES.length - 1) { if (now - this.stepAt < 25000 && this.floor <= this.step) this.floor = this.step + 1; this.setStep(this.step + 1, now); }
    else if (this.quick > 12000 && this.step > this.floor) this.setStep(this.step - 1, now);
  }
  private setStep(n: number, now: number) { this.step = n; this.slow = this.quick = 0; this.frame.ms = 0; this.stepAt = now; this.resize(); }
  /** Build shaders behind the loading screen so the first chase does not stutter. All of them are started first, so the driver can work on them side by side. */
  async warm() {
    const r = this.renderer, t0 = performance.now(), spare = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType }), main = this.post ? spare : null;
    r.setRenderTarget(main); r.compile(this.scene, this.camera); r.compile(this.outro.scene, this.outro.camera);
    r.setRenderTarget(spare); if (this.post) { r.compile(this.keyScene, this.keyCam); this.post.warm(r); } else r.compile(this.outro.scene, this.outro.camera); // the puddles mirror the scene into a texture
    r.setRenderTarget(null);
    while (performance.now() - t0 < 30000 && !(r.info.programs ?? []).every(p => (p as unknown as { isReady(): boolean }).isReady())) await new Promise(f => setTimeout(f, 10));
    const t1 = performance.now();
    if (this.post) { for (const id of [...new Set([...this.stale, ...roomList.map(q => q.id)])]) { for (let f = 0; f < 6; f++) this.shootFace(id, f, this.spare!); this.swap(id); } this.stale = []; this.face = 0; }
    const t2 = performance.now();
    this.flash.intensity = 1; r.shadowMap.needsUpdate = this.quality !== 'low'; this.drawAll(this.scene, this.camera, main); this.flash.intensity = 0; this.drawAll(this.outro.scene, this.outro.camera, main); spare.dispose();
    this.warmMs = { shaders: Math.round(t1 - t0), reflections: Math.round(t2 - t1), uploads: Math.round(performance.now() - t2) };
  }
  /** One frame with nothing hidden or culled: every texture, mesh and shadow variant reaches the card now, not when it first comes into view. */
  private drawAll(scene: THREE.Scene, cam: THREE.Camera, to: THREE.WebGLRenderTarget | null) {
    const lit = new Set<THREE.Object3D>(), was: [THREE.Object3D, boolean, boolean][] = []; scene.traverseVisible(o => { if ((o as THREE.Light).isLight) lit.add(o); });
    scene.traverse(o => { was.push([o, o.visible, o.frustumCulled]); o.visible = !(o as THREE.Light).isLight || lit.has(o); o.frustumCulled = false; }); // the same lights as before, or every shader would be built again
    this.renderer.setRenderTarget(to); this.renderer.render(scene, cam); this.renderer.setRenderTarget(null);
    for (const [o, v, c] of was) { o.visible = v; o.frustumCulled = c; }
  }
  private probe(p: Vec3) {
    const id = LIT.room = roomAt(p) ?? (p.x < 10 ? 'west' : 'exit'), r = rooms[id];
    this.baker.probe(id, Math.min(r.x1 - 0.1, Math.max(r.x0 + 0.1, p.x)), p.y, Math.min(r.z1 - 0.1, Math.max(r.z0 + 0.1, p.z)), this.baker.ctx, this.light, LIT.dir);
    return this.school.probe(p, this.light);
  }
}

/** Lens pattern for the flashlight: hot centre, a dim ring, uneven glass. */
function flashCookie(): THREE.Texture {
  const c = document.createElement('canvas'), n = c.width = c.height = 256, g = c.getContext('2d')!, d = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x - 127.5) / 127.5, v = (y - 127.5) / 127.5, r = Math.hypot(u, v), a = Math.atan2(v, u);
    const k = 0.9 * Math.exp(-r * r * 7) + 0.34 * Math.exp(-((r - 0.62) ** 2) / 0.012) * (0.85 + 0.15 * Math.sin(a * 3 + 1)) + 0.3 * Math.max(0, 1 - r * 1.02) + 0.03 * Math.sin(r * 46) * Math.max(0, 1 - r);
    const q = Math.max(0, Math.min(1, k)) * 255, i = (y * n + x) * 4; d.data[i] = q; d.data[i + 1] = q * 0.975; d.data[i + 2] = q * (0.9 + 0.06 * r); d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}
/** Small custom shaders in the school were written for the screen's own colour space; in the HDR frame they must speak linear light. */
function linearShaders(root: THREE.Object3D, skip: THREE.Object3D) {
  const done = new Set<THREE.Material>();
  root.traverse(o => {
    const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined; if (o === skip || !m?.isShaderMaterial || done.has(m) || /colorspace_fragment/.test(m.fragmentShader)) return; done.add(m);
    const i = m.fragmentShader.lastIndexOf('}'); m.fragmentShader = m.fragmentShader.slice(0, i) + `gl_FragColor.rgb = pow(max(gl_FragColor.rgb, vec3(0.)), vec3(2.2))${m.blending === THREE.AdditiveBlending ? ' * 3.' : ''}; }`; m.needsUpdate = true;
  });
}
