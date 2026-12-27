/** The school: static rooms baked into a few meshes per room, plus the handful of things that move. */
import * as THREE from 'three';
import { ANCHOR_R, CEIL, DOOR_H, GYM_H, T3, anchorPos, cover, furniture, isOpen, lintels, lockers, openings, rooms, roomAt, roomList, servicePassage, walls, type Box, type Opening } from '../world/level.ts';
import { ANCHORS, LOCKERS, type AnchorId, type Fact, type GameEvent, type LockerId, type RoomId, type State, type Vec3 } from '../game/types.ts';
import { T } from '../content/tuning.ts';
import { FRIEND_SEATS } from '../content/friends.ts';
import { Baker, type Part, type LightCtx, type Opt, type RGB, type UV } from './build.ts';
import { Cubes } from './cubes.ts';
import { beamMaterial, paMaterial, rainGlass, weather, yardMaterial } from './outside.ts';
import * as P from './props.ts';
import { count, dice, m4, rbox, shade, tube, xform, type Get, type Mat } from './props.ts';
import { buildSurfaces, type Quality } from './surfaces.ts';
import { chalkboard, glowTexture, makeAtlas, scoreboard, sheet, type Atlas, type AtlasName, type LiveCanvas } from './textures.ts';
import { actorMaterial, bakedMaterial, setProbe } from './lit.ts';

type Side = 'n' | 's' | 'w' | 'e';
interface Skin { up: string; low: string; trim: string; floor: 'vct' | 'carpet' | 'floorwood'; floorTint: string; ceil: string; amb: RGB }
const SKIN: Record<RoomId, Skin> = {
  class104: { up: '#d2c198', low: '#8f6a42', trim: '#4a301d', floor: 'vct', floorTint: '#cfc0a0', ceil: '#cdc4ac', amb: [0.21, 0.165, 0.11] },
  west: { up: '#b8b69c', low: '#4a645d', trim: '#263a37', floor: 'vct', floorTint: '#aeb0a0', ceil: '#a8a999', amb: [0.1, 0.118, 0.11] },
  library: { up: '#a4926c', low: '#573d28', trim: '#33231a', floor: 'carpet', floorTint: '#707363', ceil: '#a89d84', amb: [0.12, 0.108, 0.078] },
  av: { up: '#836452', low: '#5e4238', trim: '#281a16', floor: 'carpet', floorTint: '#8f7060', ceil: '#6e6358', amb: [0.2, 0.16, 0.14] },
  cross: { up: '#adb0a0', low: '#66684b', trim: '#33362a', floor: 'vct', floorTint: '#a8aa9c', ceil: '#a1a498', amb: [0.1, 0.112, 0.112] },
  east: { up: '#9ba6ab', low: '#3d536b', trim: '#1e2b3a', floor: 'vct', floorTint: '#9aa3a8', ceil: '#969da0', amb: [0.085, 0.108, 0.145] },
  science: { up: '#b4bebc', low: '#607879', trim: '#2b3e41', floor: 'vct', floorTint: '#b2bab8', ceil: '#b0b6b4', amb: [0.095, 0.12, 0.135] },
  gym: { up: '#978370', low: '#5e2e29', trim: '#301613', floor: 'floorwood', floorTint: '#ccb08c', ceil: '#4a443e', amb: [0.105, 0.095, 0.1] },
  exit: { up: '#9c9a88', low: '#57594e', trim: '#2b2d27', floor: 'vct', floorTint: '#92948a', ceil: '#90928a', amb: [0.1, 0.115, 0.105] }
};
type Kind = Mat | 'board';
const H = 0.05, has = (f: Fact) => (c: LightCtx) => c.facts.has(f), powered = has('powered');
/** Where the story points next: that doorway is lit. */
const toLibrary = (c: LightCtx) => c.facts.has('revealed') && !c.facts.has('lessonDone'), toAV = (c: LightCtx) => c.facts.has('lessonDone') && !powered(c), toScience = (c: LightCtx) => powered(c) && !c.facts.has('lockBroken'), toGym = (c: LightCtx) => c.facts.has('lockBroken') && !c.facts.has('defeated');
const WARM: RGB = [1, 0.72, 0.38], COOL: RGB = [0.78, 0.95, 1], TUBE: RGB = [0.92, 1, 0.82], AMBER: RGB = [1, 0.62, 0.26], ICE: RGB = [0.25, 0.68, 1], RED: RGB = [1, 0.16, 0.08], GREEN: RGB = [0.2, 1, 0.42];
const sc = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const damp = (a: number, b: number, k: number, dt: number) => b + (a - b) * Math.exp(-k * dt);
const ease = (t: number) => t * t * (3 - 2 * t);

/** PA speaker panels: room, wall, position along it, top height. */
const PANELS: [RoomId, Side, number, number][] = [['class104', 'e', 8.9, 2.75], ['west', 'w', 11.6, 2.75], ['west', 'e', 18.6, 2.95], ['library', 'n', 18.5, 2.75], ['library', 's', 23.2, 2.8], ['av', 'n', 34.6, 2.75], ['cross', 'n', 23.4, 2.75], ['cross', 's', 16.6, 2.8], ['east', 'e', 15, 2.75], ['science', 'n', 21.4, 2.75], ['science', 's', 24.6, 2.8], ['gym', 'n', 21, 3.4], ['gym', 's', 25, 3.2], ['gym', 'w', 29, 3.2], ['gym', 'e', 34.5, 3.2]];

interface Leaf { part: Part; open: Opening | null; swing: number; k: number; obj: THREE.Object3D }
interface Cab { part: Part; handle: Part; t: number; rattle: number; swing: number }
interface AnchorFx { open: number; broken: number; core: number }

export class SchoolView {
  group = new THREE.Group();
  stats = { bakeMs: 0, buildMs: 0, texMs: 0, texMb: 0, vertices: 0, triangles: 0, meshes: 0 };
  /** Lightning becomes a faint, slow swell. */
  reducedFlash = false;
  private baker: Baker; private parts: Part[] = []; private statics = new Map<string, Part>(); private fine = new Map<string, Part>(); private baked: Part[] = []; private cubes = new Cubes(); private lamps: Set<RoomId>[] = [];
  private q: Quality; private art = (n: string): UV => this.atlas.uv(n as AtlasName); private sky: ReturnType<typeof weather>; private yard: THREE.ShaderMaterial; private boardTex: THREE.Texture; private strike = 5; private nextStrike = 14; private yards: THREE.Mesh[] = [];
  private roomLight = Object.fromEntries(roomList.map(r => [r.id, new THREE.Color(1, 1, 1)])) as Record<RoomId, THREE.Color>;
  private mats = new Map<string, THREE.Material>(); private tex: ReturnType<typeof buildSurfaces>; private atlas: Atlas;
  private ctx: LightCtx = { facts: new Set(), broken: new Set() };
  private leaves: Leaf[] = []; private cabs = {} as Record<LockerId, Cab>;
  private sheet: LiveCanvas; private board: LiveCanvas; private typed = 0; private typing = false; private four = false; private checks = 0;
  private sheetMat: THREE.MeshBasicMaterial; private boardMat: THREE.MeshBasicMaterial;
  private second: Part; private chair: Part; private chairT = -1; private books: { part: Part; yaw: number }[] = []; private bookT = -1;
  private note: Part; private noteT = -1; private noteAt = new THREE.Vector3(); private noteDir = 1;
  private passage!: Leaf; private passageOpen = false;
  private glass: THREE.ShaderMaterial; private beam = beamMaterial(); private pa = paMaterial(); private glow = glowTexture();
  private reels: Part[] = []; private reelSpin = 0; private drawer: Part; private drawerK = 0;
  private casterModel: Part; private driverModel: Part; private lockPart: Part;
  private rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; id: AnchorId | 'receiver' | 'lock' }[] = [];
  private petals: THREE.InstancedMesh; private ticks: THREE.InstancedMesh; private cores: THREE.InstancedMesh; private metal: THREE.MeshStandardMaterial;
  private halos: { s: THREE.Sprite; id: AnchorId | 'receiver' | 'lock' }[] = [];
  private afx: Record<AnchorId, AnchorFx> = { anchorA: { open: 0, broken: -1, core: 0 }, anchorB: { open: 0, broken: -1, core: 0 }, anchorC: { open: 0, broken: -1, core: 0 } };
  private flick = 0; private surge = 0; private receiverPulse = 0; private extra: (THREE.Material | THREE.Texture | THREE.BufferGeometry)[] = [];

  constructor(opts: { quality?: Quality; lowTextures?: boolean }) {
    const q = this.q = opts.quality ?? (opts.lowTextures ? 'low' : 'standard'); P.setLean(q === 'low'); let t0 = performance.now();
    this.baker = new Baker(Object.fromEntries(Object.entries(SKIN).map(([k, v]) => [k, v.amb])) as Record<RoomId, RGB>);
    this.tex = buildSurfaces(q); this.atlas = makeAtlas(q); this.boardTex = chalkboard(q); this.sky = weather(q === 'low'); this.yard = yardMaterial(this.sky); this.glass = rainGlass(this.sky, q === 'low');
    this.stats.texMs = performance.now() - t0; this.stats.texMb = this.tex.mb + (q === 'high' ? 85 + 11 : q === 'low' ? 5 : 21 + 5); t0 = performance.now();
    this.sheet = sheet(); this.sheet.draw('0||0'); this.board = scoreboard(); this.board.draw('0');
    // occluders sit slightly inside what is drawn, so recessed faces still catch light
    const slim = (b: Box, d: number): Box => ({ ...b, x0: b.x0 + d, x1: b.x1 - d, z0: b.z0 + d, z1: b.z1 - d });
    this.baker.occ.push(...walls, ...lintels, ...cover.map(c => slim(c, c.tag.includes('library') ? 0.15 : 0.12)), ...furniture.filter(b => !/desk:|driverCase|casterCase/.test(b.tag)).map(b => slim(b, 0.09)));

    for (const r of roomList) this.shell(r.id);
    for (const o of openings) this.opening(o);
    this.service();
    this.room104(); this.halls(); this.library(); this.av(); this.science(); this.gym(); this.exit();
    for (const id of LOCKERS) this.cabinet(id);

    for (const [room, side, a, y] of PANELS) { // wooden speaker boxes with a slotted grille
      const k = room === 'gym' ? 1.8 : 1; this.wall(room, side, a, y, g => { const w = g('wood'), q = g('paint'), c = '#5e4029'; rbox(w, -0.36 * k, -0.2 * k, 0, 0.36 * k, 0.26 * k, 0.12, { color: c, grain: 0, r: 0.01, skip: 'n' }); q.quad([-0.3 * k, 0.015 * k, 0.1205], [0.6 * k, 0, 0], [0, 0.215 * k, 0], { color: '#14110d', seg: 9 }); for (let i = 0; i < 7; i++) q.quad([-0.3 * k, (0.02 + i * 0.03) * k, 0.121], [0.6 * k, 0, 0], [0, 0.016 * k, 0.012], { color: '#3b332a', seg: 9 }); for (const s of [-1, 1]) for (const t of [-0.17, 0.24]) P.ball(g('metal'), s * 0.335 * k, t * k, 0.121, 0.008 * k, { color: '#9a927c', n: 6 }); });
    }
    // ---- moving pieces that are baked at rest
    this.second = this.dyn('class104', 'paint', 'second', [3.6, 2.93, 0.1], p => p.box(3.592, 2.86, 0.098, 3.608, 3.11, 0.102, { color: '#c0261a' }));
    const ks = FRIEND_SEATS.kit;
    this.chair = this.move('class104', 'metal', 'kitChair', [ks.x, 0, ks.z + 0.2], m4(ks.x, 0, ks.z), g => P.chair(g('metal'), '#4b6677'));
    for (const [x, z, yaw] of [[17.92, 2.3, 0.62], [24.45, 7.75, -0.55]] as const) {
      this.decalFlat('library', 'returns', x, z, 0.52, 0.65);
      const part = this.dyn('library', 'atlas', 'book', [x, 0, z - 0.06], p => { p.quad([x - 0.15, 0.03, z + 0.14], [0.3, 0, 0], [0, 0, -0.4], { uv: this.atlas.uv('cover') }); p.box(x - 0.15, 0, z - 0.26, x + 0.15, 0.03, z + 0.14, { faces: 'nsew', color: '#e9dcc0', uv: this.atlas.uv('pages') }); });
      this.books.push({ part, yaw });
    }
    this.note = this.dyn('library', 'atlas', 'note', [0, 0, 0], p => { p.quad([-0.17, 0, 0.12], [0.34, 0, 0], [0, 0, -0.25], { uv: this.atlas.uv('note'), emit: this.baker.emitter([0.75, 0.7, 0.55]) }); });
    const rx = T3.recorder.x, rz = T3.recorder.z;
    for (const d of [-0.27, 0.27]) this.reels.push(this.move('av', 'metal', 'reel', [rx + d, 1.085, rz + 0.028], m4(rx + d, 1.085, rz + 0.028, 0.67), g => {
      const p = g('metal'); p.rod([0, 0.0, 0], [0, 0.004, 0], 0.2, { color: '#8d8f8c', n: 28 }); p.rod([0, 0.004, 0], [0, 0.03, 0], d < 0 ? 0.155 : 0.1, { color: '#2e1c12', n: 28 });
      for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283, pts: RGB[] = [0.05, 0.12, 0.195].flatMap(r => [[Math.cos(a - 0.32) * r, 0.034, Math.sin(a - 0.32) * r], [Math.cos(a + 0.32) * r, 0.034, Math.sin(a + 0.32) * r]] as RGB[]); p.quad(pts[0], [pts[1][0] - pts[0][0], 0, pts[1][2] - pts[0][2]], [pts[4][0] - pts[0][0], 0, pts[4][2] - pts[0][2]].map(v => v * 0.98) as RGB, { color: '#8b8c88', seg: 9 }); rbox(p, -0.022, 0.03, 0.03, 0.022, 0.036, 0.195, { color: '#8b8c88' }); xform(p, count(p) - 24, m4(0, 0, 0, 0, a)); }
      p.geo(new THREE.TorusGeometry(0.195, 0.006, 5, 32), m4(0, 0.033, 0, Math.PI / 2), { color: '#c3c4bf' }); p.rod([0, 0.03, 0], [0, 0.05, 0], 0.03, { color: '#8a2a20', n: 14 });
    }));
    const dv = T3.driver;
    this.drawer = this.dyn('science', 'metal', 'drawer', [dv.x, dv.y, 15.6], p => { rbox(p, dv.x - 0.42, 0.62, 15.6, dv.x + 0.42, 0.98, 15.63, { color: '#7d898b' }); tube(p, [[dv.x - 0.13, 0.88, 15.63], [dv.x - 0.12, 0.88, 15.672], [dv.x + 0.12, 0.88, 15.672], [dv.x + 0.13, 0.88, 15.63]], 0.009, { color: '#aeb4b2', n: 6, seg: 10 }); p.box(dv.x - 0.4, 0.62, 15.2, dv.x + 0.4, 0.65, 15.6, { color: '#26343a', faces: 't' }); });
    // authored (and lit) in its raised position
    this.driverModel = this.dyn('science', 'metal', 'driver', [dv.x, dv.y + 0.3, 15.96], p => {
      const g = this.baker.emitter(sc(ICE, 1.6));
      p.rod([dv.x - 0.28, 1.04, 15.78], [dv.x + 0.1, 1.04, 15.78], 0.055, { r2: 0.075, color: '#6b7c86', n: 14 }); for (const o of [-0.05, 0.05]) p.rod([dv.x + 0.1, 1.04, 15.78 + o], [dv.x + 0.32, 1.04, 15.78 + o * 0.7], 0.014, { color: '#d3dde0' }); for (const x of [-0.22, -0.1, 0.03]) p.geo(new THREE.TorusGeometry(0.071, 0.008, 5, 16), m4(dv.x + x, 1.04, 15.78, 0, 1.571), { color: '#2a3036' });
      p.geo(new THREE.SphereGeometry(0.05, 12, 9), m4(dv.x + 0.13, 1.04, 15.78), { emit: g }); p.rod([dv.x - 0.2, 1.02, 15.78], [dv.x - 0.24, 1.0, 15.91], 0.03, { color: '#6d4a30' });
    });
    const cv = T3.caster;
    this.casterModel = this.dyn('science', 'metal', 'caster', [cv.x, cv.y, cv.z], p => {
      const g = this.baker.emitter(sc(ICE, 1.5));
      p.geo(new THREE.CylinderGeometry(0.13, 0.03, 0.26, 20, 1, true), m4(cv.x + 0.05, 1.16, cv.z, 0, 0, -1.2), { color: '#a9854a' }); p.geo(new THREE.CylinderGeometry(0.128, 0.03, 0.25, 20, 1, true).scale(-1, 1, 1), m4(cv.x + 0.052, 1.16, cv.z, 0, 0, -1.2), { color: '#4a3316' }); p.geo(new THREE.TorusGeometry(0.13, 0.007, 6, 24), m4(cv.x + 0.171, 1.207, cv.z, 0, 0, -1.2).multiply(m4(0, 0, 0, Math.PI / 2)), { color: '#c7a565' });
      p.rod([cv.x - 0.08, 1.11, cv.z], [cv.x - 0.2, 1.06, cv.z], 0.035, { color: '#2e3a40', n: 12 }); p.geo(new THREE.TorusGeometry(0.06, 0.013, 8, 20), m4(cv.x - 0.1, 1.1, cv.z, 0, 1.57, 0), { emit: g }); p.rod([cv.x - 0.14, 1.08, cv.z], [cv.x - 0.16, 0.97, cv.z], 0.022, { color: '#6d4a30' });
    });
    const lk = T3.lock;
    const heart = this.baker.emitter([2.6, 0.8, 0.25]), veins = this.baker.emitter([0.9, 0.3, 0.08]);
    this.lockPart = this.move('science', 'metal', 'lock', [lk.x, lk.y, lk.z], this.on('science', 'w', lk.z, lk.y, 0.03), g => { const p = g('metal'); P.growth(g, 31, 9, 1.35, veins, { r: 0.055, from: 0.12, floor: -1.36 }); P.ball(p, 0, 0, 0.02, [0.21, 0.21, 0.12], { color: '#1c1822', n: 16 }); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; tube(p, [[Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0.06], [Math.cos(a + 0.3) * 0.13, Math.sin(a + 0.3) * 0.13, 0.15], [Math.cos(a + 0.5) * 0.05, Math.sin(a + 0.5) * 0.05, 0.17]], t => 0.03 * (1 - t) + 0.006, { color: '#241d2a', n: 6, seg: 8 }); } P.ball(p, 0, 0, 0.1, 0.085, { emit: heart, n: 14 }); });

    // ---- finish meshes
    for (const key of new Set([...this.statics.keys(), ...this.fine.keys()])) {
      const a = this.statics.get(key), b = this.fine.get(key), any = (a ?? b)!, mat = this.material(any.room, any.mat as Kind);
      if (a) this.baked.push(a);
      if (a && b) { // one draw: baked vertices first, probe-lit ones after
        const m = new P.Shape(a.room, a.mat), n = count(a); for (const k of ['pos', 'nor', 'uv', 'col', 'emit'] as const) m[k] = a[k].concat(b[k]); m.idx = a.idx.concat(b.idx.map(i => i + n)); m.finish(mat);
        for (const p of [a, b]) { p.mesh = m.mesh; p.bakeAttr = m.bakeAttr; p.dirAttr = m.dirAttr; } this.cubes.place(b, n);
      } else any.finish(mat);
      if (any.mat === 'glass') { any.mesh.renderOrder = 2; } this.parts.push(any); this.group.add(any.mesh);
    }
    this.baked.push(...this.cubes.finish()); this.baker.emitters.forEach((_, i) => { this.lamps[i] = new Set(); }); for (const p of this.baked) for (const e of p.emit) if (e >= 0) this.lamps[e].add(p.room);
    this.group.traverse(o => { const g = (o as THREE.Mesh).geometry; if (!g) return; this.stats.vertices += g.attributes.position.count; this.stats.triangles += (g.index?.count ?? 0) / 3; o.updateMatrixWorld(); });
    this.stats.buildMs = performance.now() - t0;
    this.rebake(this.baked); this.cubes.refresh();

    // ---- unbaked: screens, glows, rings, shells
    this.sheetMat = new THREE.MeshBasicMaterial({ map: this.sheet.tex }); this.boardMat = new THREE.MeshBasicMaterial({ map: this.board.tex });
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 1.56), this.sheetMat); sm.position.set(7.35, 1.72, 0.085); sm.name = 'sheet';
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.65), this.boardMat); bm.position.set(21, 4.55, 39.82); bm.rotation.y = Math.PI; bm.name = 'scoreboard';
    this.group.add(sm, bm);
    const beam = new THREE.BufferGeometry(), L = [7.1, 2.86, 5.24], bq = [[6.18, 0.95], [8.52, 0.95], [8.52, 2.5], [6.18, 2.5]], bp: number[] = [], bu: number[] = [];
    for (let i = 0; i < 4; i++) { const a = bq[i], b = bq[(i + 1) % 4]; bp.push(...L, a[0], a[1], 0.1, b[0], b[1], 0.1); bu.push(0.5, 0, 0, 1, 1, 1); }
    beam.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); beam.setAttribute('uv', new THREE.Float32BufferAttribute(bu, 2));
    const beamMesh = new THREE.Mesh(beam, this.beam); beamMesh.renderOrder = 3; this.group.add(beamMesh);
    this.windowsGlass(); this.paPanels();

    this.metal = actorMaterial({ color: '#4a5563', roughness: 0.45, metalness: 0.35 }); setProbe(this.metal, new THREE.Color(0.55, 0.6, 0.7));
    const petal = new THREE.SphereGeometry(0.3, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5); petal.scale(0.75, 0.62, 1.25); petal.translate(0, 0, 0.32);
    this.petals = new THREE.InstancedMesh(petal, this.metal, 18); this.petals.frustumCulled = false; this.petals.name = 'petals';
    this.ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.17, 0.07, 0.05), new THREE.MeshBasicMaterial({ toneMapped: false }), 24); this.ticks.frustumCulled = false; this.ticks.name = 'ticks';
    this.cores = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.19, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), 3); this.cores.frustumCulled = false; this.cores.name = 'cores';
    this.group.add(this.petals, this.ticks, this.cores);
    const ring = (id: AnchorId | 'receiver' | 'lock', p: Vec3, yaw: number, R: number, r: number) => {
      const mat = new THREE.MeshBasicMaterial({ toneMapped: false }), mesh = new THREE.Mesh(new THREE.TorusGeometry(R, r, 8, 36), mat); mesh.position.set(p.x, p.y, p.z); mesh.rotation.y = yaw; this.group.add(mesh); this.rings.push({ mesh, mat, id });
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0x1a5a90 })); s.position.copy(mesh.position); s.scale.setScalar(R * 4.4); this.group.add(s); this.halos.push({ s, id }); return mesh;
    };
    for (const id of ANCHORS) ring(id, anchorPos[id], anchorPos[id].face, ANCHOR_R, 0.045);
    ring('receiver', { ...T3.receiver, z: 15.64 }, 0, 0.26, 0.028); ring('lock', { x: 14.2, y: lk.y, z: lk.z }, Math.PI / 2, 0.27, 0.022);
    this.group.traverse(o => { o.matrixAutoUpdate = true; if ((o as THREE.Mesh).isMesh) this.stats.meshes++; });
    this.shadows();
  }

  // ------------------------------------------------------------------ helpers
  private material(room: RoomId, m: Kind): THREE.Material {
    const key = room + m; let k = this.mats.get(key);
    if (!k) {
      const s = SKIN[room];
      if (m === 'glass') k = clearGlass();
      else if (m === 'atlas' || m === 'board') k = bakedMaterial({ map: m === 'board' ? this.boardTex : this.atlas.tex, vertexColors: true, roughness: m === 'board' ? 0.62 : 0.7, alphaTest: m === 'atlas' ? 0.45 : 0 });
      else { const t = this.tex[m === 'floor' ? s.floor : m]; k = tinted(m, bakedMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, vertexColors: true, roughness: m === 'wood' ? 1.25 : 1, metalness: m === 'metal' ? 0.22 : 0 })); }
      (k as THREE.MeshStandardMaterial).userData.uLight.value = this.roomLight[room]; this.mats.set(key, k);
    }
    return k;
  }
  private g(room: RoomId, m: Kind): Part { const k = room + m; let p = this.statics.get(k); if (!p) this.statics.set(k, p = new P.Shape(room, m)); return p; }
  /** Probe-lit props: modelled around the origin, then placed by a matrix. */
  private put(room: RoomId, m: THREE.Matrix4, f: (g: Get) => void) {
    const used = new Map<Part, number>(); f(k => { const key = room + k; let p = this.fine.get(key); if (!p) this.fine.set(key, p = new P.Shape(room, k)); if (!used.has(p)) used.set(p, count(p)); return p; });
    for (const [p, a] of used) xform(p, a, m); this.cubes.add(room, [...used].map(([p, a]) => ({ p, a, b: count(p) })));
  }
  /** Placement on a wall: local x runs left to right, y up, z into the room; `a` = position along the wall. */
  private on(room: RoomId, side: Side, a: number, y: number, off = 0) { const r = rooms[room], d = H + off; return side === 'n' ? m4(a, y, r.z0 + d) : side === 's' ? m4(a, y, r.z1 - d, 0, Math.PI) : side === 'w' ? m4(r.x0 + d, y, a, 0, Math.PI / 2) : m4(r.x1 - d, y, a, 0, -Math.PI / 2); }
  private wall(room: RoomId, side: Side, a: number, y: number, f: (g: Get) => void) { this.put(room, this.on(room, side, a, y), f); }
  /** A probe-lit prop that moves on its own. */
  private move(room: RoomId, m: Kind, name: string, pivot: RGB, at: THREE.Matrix4, f: (g: Get) => void): Part {
    const p = new P.Shape(room, m, name); f(() => p); xform(p, 0, at); this.cubes.add(room, [{ p, a: 0, b: count(p) }]); this.group.add(p.finish(this.material(room, m), pivot)); this.parts.push(p); return p;
  }
  private dyn(room: RoomId, m: Kind, name: string, pivot: RGB, f: (p: Part) => void): Part { const p = new P.Shape(room, m, name); f(p); this.group.add(p.finish(this.material(room, m), pivot)); this.parts.push(p); this.baked.push(p); return p; }
  /** Span a..b (along the wall, a<b) by y0..y1 on the inner face of a wall, pushed out by `off`. Reads left to right. */
  private span(p: Part, room: RoomId, side: Side, a: number, b: number, y0: number, y1: number, k: Opt & { off?: number } = {}) {
    const r = rooms[room], o = H + (k.off ?? 0), w = b - a, v: RGB = [0, y1 - y0, 0], t = k.tile ?? 1.6;
    const uv = k.uv ?? [a / t, y0 / t, b / t, y1 / t] as UV, kk = { ...k, uv };
    if (side === 'n') p.quad([a, y0, r.z0 + o], [w, 0, 0], v, kk); else if (side === 's') p.quad([b, y0, r.z1 - o], [-w, 0, 0], v, kk);
    else if (side === 'w') p.quad([r.x0 + o, y0, b], [0, 0, -w], v, kk); else p.quad([r.x1 - o, y0, a], [0, 0, w], v, kk);
  }
  /** Shallow box on a wall. */
  private slab(room: RoomId, side: Side, a: number, b: number, y0: number, y1: number, depth: number, k: Opt & { m?: Kind; from?: number } = {}) {
    const r = rooms[room], p = this.g(room, k.m ?? 'paint'), d0 = H + (k.from ?? 0), d1 = d0 + depth;
    if (side === 'n') p.box(a, y0, r.z0 + d0, b, y1, r.z0 + d1, k); else if (side === 's') p.box(a, y0, r.z1 - d1, b, y1, r.z1 - d0, k);
    else if (side === 'w') p.box(r.x0 + d0, y0, a, r.x0 + d1, y1, b, k); else p.box(r.x1 - d1, y0, a, r.x1 - d0, y1, b, k);
  }
  private decal(room: RoomId, side: Side, name: AtlasName, c: number, y: number, w: number, h: number, k: Opt & { off?: number; frame?: string } = {}) {
    this.span(this.g(room, 'atlas'), room, side, c - w / 2, c + w / 2, y - h / 2, y + h / 2, { off: 0.012, ...k, uv: this.atlas.uv(name) });
    if (k.frame) this.slab(room, side, c - w / 2 - 0.05, c + w / 2 + 0.05, y - h / 2 - 0.05, y + h / 2 + 0.05, (k.off ?? 0.012) - 0.004, { color: k.frame });
  }
  private decalFlat(room: RoomId, name: AtlasName, x: number, z: number, w: number, d: number, k: Opt = {}) { this.g(room, 'atlas').quad([x - w / 2, 0.006, z + d / 2], [w, 0, 0], [0, 0, -d], { ...k, uv: this.atlas.uv(name) }); }
  /** Double-sided sign hung from the ceiling across a hall. */
  private hang(room: RoomId, a: AtlasName, b: AtlasName, x: number, z: number, w: number, h: number, axis: 'x' | 'z', y: number, emit: number) {
    const p = this.g(room, 'atlas'), d = 0.04;
    if (axis === 'z') { p.quad([x - w / 2, y, z + d], [w, 0, 0], [0, h, 0], { uv: this.atlas.uv(a), emit }); p.quad([x + w / 2, y, z - d], [-w, 0, 0], [0, h, 0], { uv: this.atlas.uv(b), emit }); }
    else { p.quad([x + d, y, z + w / 2], [0, 0, -w], [0, h, 0], { uv: this.atlas.uv(a), emit }); p.quad([x - d, y, z - w / 2], [0, 0, w], [0, h, 0], { uv: this.atlas.uv(b), emit }); }
    const q = this.g(room, 'paint'), W = w / 2 + 0.03, B = d - 0.004; if (axis === 'z') q.box(x - W, y - 0.03, z - B, x + W, y + h + 0.03, z + B, { color: '#17191c' }); else q.box(x - B, y - 0.03, z - W, x + B, y + h + 0.03, z + W, { color: '#17191c' });
    for (const s of [-1, 1]) q.rod(axis === 'z' ? [x + s * w * 0.4, y + h, z] : [x, y + h, z + s * w * 0.4], axis === 'z' ? [x + s * w * 0.4, CEIL, z] : [x, CEIL, z + s * w * 0.4], 0.012, { color: '#333', n: 5 });
  }
  private shell(id: RoomId) {
    const r = rooms[id], s = SKIN[id], fine = id === 'class104', seg = fine ? (this.q === 'low' ? 0.22 : 0.16) : id === 'gym' ? 0.45 : 0.33, tile = this.tex[s.floor].metres, CT = 2.4, WT = 3.2;
    const floor = this.g(id, 'floor'), f0 = count(floor); floor.quad([r.x0, 0, r.z1], [r.x1 - r.x0, 0, 0], [0, 0, r.z0 - r.z1], { seg, color: s.floorTint, uv: [r.x0 / tile, -r.z1 / tile, r.x1 / tile, -r.z0 / tile] });
    for (let i = f0; i < count(floor); i++) { // dirt gathers along the walls and in the corners; feet keep the middle pale
      const x = floor.pos[i * 3], z = floor.pos[i * 3 + 2], d = Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z), n = Math.sin(x * 1.9 + Math.sin(z * 1.3) * 1.6) * Math.sin(z * 1.7 + 0.6), k = 0.6 + 0.4 * Math.min(1, d / 0.55) + 0.07 * n; for (let c = 0; c < 3; c++) floor.col[i * 3 + c] *= k * (c === 2 ? 0.93 + 0.07 * Math.min(1, d) : 1);
    }
    this.g(id, 'ceil').quad([r.x0, r.h, r.z0], [r.x1 - r.x0, 0, 0], [0, 0, r.z1 - r.z0], { seg: 0.7, color: s.ceil, uv: [r.x0 / CT, r.z0 / CT, r.x1 / CT, r.z1 / CT] });
    const W = 1.12, tint = new THREE.Color(s.up), wall = this.g(id, 'wall');
    for (const side of ['n', 's', 'w', 'e'] as Side[]) {
      const [a0, a1, c] = side === 'n' ? [r.x0, r.x1, r.z0] : side === 's' ? [r.x0, r.x1, r.z1] : side === 'w' ? [r.z0, r.z1, r.x0] : [r.z0, r.z1, r.x1], ax = side === 'n' || side === 's' ? 'z' : 'x';
      const cuts: [number, number, number, number][] = openings.filter(o => o.axis === ax && (ax === 'x' ? o.x : o.z) === c && (o.a === id || o.b === id)).map(o => { const m = ax === 'x' ? o.z : o.x; return [m - o.w / 2, m + o.w / 2, 0, DOOR_H]; });
      for (const w of this.wins) if (w.room === id && w.side === side) cuts.push([w.a, w.b, w.y0, w.y1]);
      if (id === 'west' && side === 'w') cuts.push([servicePassage.z - servicePassage.w / 2, servicePassage.z + servicePassage.w / 2, 0, 2.15]);
      const xs = [...new Set([a0, a1, ...cuts.flatMap(k => [k[0], k[1]])])].sort((p, q) => p - q);
      const strip = (a: number, b: number, y0: number, y1: number) => {
        const bands: [number, number, THREE.ColorRepresentation, number][] = [[0, W, s.low, 0], [W, W + 0.07, s.trim, 0], [W + 0.07, WT, tint, 0]]; for (let y = WT; y < r.h; y += 2) bands.push([y, y + 2, tint, 1.2 - y]); // above 3.2 m the clean upper courses repeat
        for (const [p, q, col, o] of bands) { const lo = Math.max(y0, p), hi = Math.min(y1, q, r.h), v = lo + o; if (hi > lo + 1e-4) this.span(wall, id, side, a, b, lo, hi, { color: col, seg: fine ? 0.3 : 0.4, uv: [a / WT, v / WT, b / WT, (hi + o) / WT] }); }
        if (y0 === 0) { this.slab(id, side, a, b, 0, 0.115, 0.014, { color: '#1d1b19', seg: 0.6, faces: 'nsewt' }); this.slab(id, side, a, b, 0, 0.012, 0.035, { color: '#1d1b19', seg: 0.6, faces: 'nsewt' }); }
        if (y1 === r.h) this.slab(id, side, a, b, r.h - 0.028, r.h, 0.024, { m: 'metal', color: '#a9a698', seg: 1.2, faces: 'nsewb' });
      };
      for (let i = 0; i + 1 < xs.length; i++) { const a = xs[i], b = xs[i + 1], cut = cuts.find(k => (a + b) / 2 > k[0] && (a + b) / 2 < k[1]); if (!cut) strip(a, b, 0, r.h); else { if (cut[2] > 0) strip(a, b, 0, cut[2]); strip(a, b, cut[3], r.h); } }
    }
  }
  /** Outside windows. */
  private wins: { room: RoomId; side: Side; a: number; b: number; y0: number; y1: number }[] = [
    ...[1.2, 3.9, 6.6].map(z => ({ room: 'class104' as RoomId, side: 'w' as Side, a: z, b: z + 2.2, y0: 0.95, y1: 2.8 })),
    { room: 'av', side: 'n', a: 31.2, b: 32.8, y0: 1, y1: 2.45 }, { room: 'east', side: 'e', a: 20.7, b: 22.3, y0: 1, y1: 2.45 }, { room: 'exit', side: 's', a: 19.6, b: 22.4, y0: 0.35, y1: 2.45 }
  ];
  private windowsGlass() {
    const make = (k: 0 | 1, mat: THREE.Material, name: string) => {
      const pos: number[] = [], uv: number[] = [], wall: number[] = [], idx: number[] = [];
      for (const w of this.wins) {
        if (k && w.room === 'class104' && w.a > 1.3) continue; // one backdrop serves all three classroom windows
        const r = rooms[w.room], c = w.side === 'w' ? r.x0 : w.side === 'e' ? r.x1 : w.side === 'n' ? r.z0 : r.z1, X = w.side === 'w' || w.side === 'e', sg = w.side === 'w' || w.side === 'n' ? -1 : 1, b = pos.length / 3, m = w.room === 'class104' ? 5 : (w.a + w.b) / 2;
        const [a0, a1, y0, y1, p] = k ? [m - 9, m + 9, -2.5, 7, c + sg * 1.9] : [w.a, w.b, w.y0, w.y1, c];
        for (const [q, y] of [[a0, y0], [a1, y0], [a1, y1], [a0, y1]]) { pos.push(...(X ? [p, y, q] : [q, y, p])); uv.push(q, y); wall.push(X ? sg : 0, X ? 0 : sg, c * sg); }
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('wall', new THREE.Float32BufferAttribute(wall, 3)); g.setIndex(idx);
      const m = new THREE.Mesh(g, mat); m.name = name; this.group.add(m); return m;
    };
    const y = make(1, this.yard, 'yard'), g = make(0, this.glass, 'glass'); g.renderOrder = 2; this.yards = [y, g];
  }
  private windowFrame(w: SchoolView['wins'][number], blind = 0) {
    const { room, side, a, b, y0, y1 } = w, c = '#a9a48f', h = y1 - y0, m = (a + b) / 2, L = b - a;
    this.put(room, this.on(room, side, m, y0), g => {
      const p = g('metal'), box = (x0: number, v0: number, x1: number, v1: number, d0 = -0.1, d1 = 0.0, col = c) => rbox(p, x0, v0, d0, x1, v1, d1, { color: col, r: 0.007 });
      box(-L / 2, 0, -L / 2 + 0.06, h); box(L / 2 - 0.06, 0, L / 2, h); box(-L / 2, 0, L / 2, 0.06); box(-L / 2, h - 0.06, L / 2, h); box(-0.03, 0, 0.03, h, -0.1, 0.005); box(-L / 2, h * 0.62, L / 2, h * 0.62 + 0.045, -0.09, 0.002);
      for (const [x0, x1] of [[-L / 2 + 0.06, -0.03], [0.03, L / 2 - 0.06]]) { box(x0, h * 0.62 - 0.03, x1, h * 0.62, -0.07, 0.012, '#97927e'); box((x0 + x1) / 2 - 0.05, h * 0.62 - 0.02, (x0 + x1) / 2 + 0.05, h * 0.62 + 0.005, 0.0, 0.035, '#6f6a5a'); }
      rbox(p, -L / 2 - 0.08, -0.045, -0.02, L / 2 + 0.08, 0, 0.13, { color: '#b5af9a', r: 0.012 });
    });
    if (blind) this.put(room, this.on(room, side, m, y1 + 0.03, 0.01), g => P.blind(g, L - 0.04, blind, blind > 0.4 ? 0.09 : 0.0));
  }
  private fixture(room: RoomId, x: number, z: number, k: { c?: RGB; i?: number; r?: number; on?: (c: LightCtx) => boolean; alongX?: boolean; dead?: boolean; y?: number } = {}) {
    const c = k.c ?? TUBE, y = k.y ?? CEIL, on = k.on, seed = Math.round(x * 7 + z * 3), broken = !!k.dead && seed % 2 === 0;
    const e = this.baker.emitter(cx => k.dead || (on && !on(cx)) ? broken ? [0.02, 0.02, 0.02] : [0.05, 0.055, 0.05] : sc(c, 2.2));
    this.put(room, m4(x, y, z, 0, k.alongX ? 0 : Math.PI / 2), g => P.troffer(g, this.art, e, { broken, seed }));
    if (!k.dead) this.baker.lights.push({ p: [x, y - 0.13, z], c, i: k.i ?? 2, r: k.r ?? 7, on });
  }
  /** A lay-in tile that came down, and what was above it. */
  private missingTile(room: RoomId, i: number, j: number, wires: number) {
    const x = (i + 0.5) * 0.6, z = (j + 0.5) * 0.6, y = CEIL - 0.003; this.g(room, 'atlas').quad([x - 0.3, y, z - 0.3], [0.6, 0, 0], [0, 0, 0.6], { uv: this.art('hole') }); const d = dice(i * 13 + j);
    this.put(room, m4(x, y, z), g => { for (let n = 0; n < wires; n++) { const a = d.r(-0.2, 0.2), b = d.r(-0.2, 0.2), l = d.r(0.18, 0.62); tube(g('metal'), [[a, 0.02, b], [a + d.r(-0.05, 0.05), -l * 0.5, b + d.r(-0.05, 0.05)], [a + d.r(-0.12, 0.12), -l, b + d.r(-0.12, 0.12)]], 0.006, { color: d.pick(['#161616', '#6a2a1c', '#8a8a80']), n: 5, seg: 8 }); } const q = count(g('paint')); rbox(g('paint'), -0.29, -0.012, 0, 0.29, 0, 0.5, { color: '#5f5b50', r: 0.004 }); xform(g('paint'), q, m4(0, -0.01, -0.29, 1.15)); });
  }
  private sconce(room: RoomId, x: number, y: number, z: number, nx: number, nz: number, k: { c?: RGB; i?: number; r?: number; shade?: string; on?: (c: LightCtx) => boolean } = {}) {
    const p = this.g(room, 'paint'), c = k.c ?? WARM, on = k.on, e = this.baker.emitter(cx => on && !on(cx) ? [0.03, 0.03, 0.03] : sc(c, 2.6));
    const X = x + nx * 0.09, Z = z + nz * 0.09; p.rod([x, y + 0.02, z], [X, y + 0.1, Z], 0.013, { color: '#b58a3c', n: 6 });
    p.geo(new THREE.CylinderGeometry(0.045, 0.1, 0.1, 12, 1, true), m4(X, y + 0.05, Z), { color: k.shade ?? '#1f6b45' }); p.geo(new THREE.SphereGeometry(0.055, 8, 6), m4(X, y + 0.01, Z), { emit: e });
    this.baker.lights.push({ p: [x + nx * 0.25, y - 0.05, z + nz * 0.25], c, i: k.i ?? 1.5, r: k.r ?? 5, on });
  }
  private hallLockers(room: RoomId, side: Side, a: number, b: number, col: string) {
    const n = Math.round((b - a) / 0.42), w = (b - a) / n, base = new THREE.Color(col); this.slab(room, side, a - 0.01, b + 0.01, 2.0, 2.05, 0.06, { m: 'metal', color: shade(base, 0.5) });
    if (this.q !== 'low') { for (let i = 0; i < n; i++) this.wall(room, side, a + (i + 0.5) * w, 0, g => P.locker(g, this.art, base, i + Math.round(a * 10), w)); return; }
    this.slab(room, side, a, b, 0.1, 2.0, 0.045, { m: 'metal', color: shade(base, 0.55), faces: 'nsewt', seg: 0.6 });
    for (let i = 0; i < n; i++) this.span(this.g(room, 'atlas'), room, side, a + i * w, a + (i + 1) * w, 0.12, 2.0, { off: 0.047, color: shade(base, 0.8).offsetHSL(0, 0, ((i * 37) % 11 - 5) * 0.006), uv: this.atlas.uv((i * 7) % 5 === 2 ? 'lockerB' : 'lockerA'), seg: 0.5 });
  }
  private board4(room: RoomId, side: Side, a: number, y: number, w: number, h: number, seed: number, n: number) { this.wall(room, side, a, y, g => P.sheets(g, this.art, w, h, seed, n)); }
  /** Pipe with straps, lit along its length. */
  private pipe(room: RoomId, pts: RGB[], r: number, c: string) { const p = this.g(room, 'metal'); for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(L / 0.9)); tube(p, Array.from({ length: n + 1 }, (_, k) => a.map((v, q) => v + (b[q] - v) * k / n) as RGB), r, { color: c, n: 7, smooth: false }); for (let k = 1; k < L / 2.4; k++) { const t = k * 2.4 / L, q = a.map((v, w) => v + (b[w] - v) * t) as RGB, d = b.map((v, w) => (v - a[w]) / L * 0.02) as RGB; p.rod(q.map((v, w) => v - d[w]) as RGB, q.map((v, w) => v + d[w]) as RGB, r * 1.25, { color: '#5d5c55', n: 7 }); } } }

  // ------------------------------------------------------------------ doors
  private opening(o: Opening) {
    const rm = [o.a, o.b], ax = o.axis, m = ax === 'x' ? o.z : o.x, c = ax === 'x' ? o.x : o.z, a = m - o.w / 2, b = m + o.w / 2;
    const B = (p: Part, u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, k: Opt) => ax === 'x' ? p.box(v0, y0, u0, v1, y1, u1, k) : p.box(u0, y0, v0, u1, y1, v1, k);
    rm.forEach(id => { const r = rooms[id], lo = (ax === 'x' ? r.x1 : r.z1) === c, v0 = lo ? c - 0.085 : c, v1 = lo ? c : c + 0.085, p = this.g(id, 'metal'), t = shade(SKIN[id].trim, 1.5);
      for (const [u0, u1] of [[a - 0.09, a + 0.035], [b - 0.035, b + 0.09]]) { B(p, u0, 0, v0, u1, DOOR_H + 0.09, v1, { color: t, seg: 0.5 }); B(p, u0 - 0.008, 0, lo ? v0 + 0.02 : v0, u0 + 0.014, DOOR_H + 0.098, lo ? v1 : v1 - 0.02, { color: shade(t, 0.6), seg: 0.8 }); } B(p, a, DOOR_H - 0.035, v0, b, DOOR_H + 0.09, v1, { color: t, seg: 0.5 });
      // status lamp over every gated door
      if (o.flag && o.flag !== 'revealed') { const e = this.baker.emitter(cx => isOpen(o, cx.facts) ? sc(GREEN, 0.95) : sc(RED, 1)), s = lo ? c - 0.12 : c + 0.085; B(p, m - 0.2, DOOR_H + 0.1, s, m + 0.2, DOOR_H + 0.2, s + 0.035, { color: '#26282a' }); B(this.g(id, 'paint'), m - 0.17, DOOR_H + 0.12, lo ? s - 0.012 : s + 0.035, m + 0.17, DOOR_H + 0.18, lo ? s : s + 0.047, { emit: e }); }
    });
    // worn steel threshold
    this.put(o.a, ax === 'x' ? m4(c, 0, m, 0, Math.PI / 2) : m4(m, 0, c), g => { rbox(g('metal'), -o.w / 2 + 0.03, 0, -0.07, o.w / 2 - 0.03, 0.008, 0.07, { color: '#5b5850', r: 0.004 }); });
    if (!o.flag) return;
    // leaves swing into room b (into A/V where that keeps the hall clear)
    const into = o.a === 'science' ? 1 : o.a === 'av' ? -1 : o.b === 'science' ? 1 : 1; // +1 = towards +axis
    const dir = o.a === 'science' ? -1 : into, flat = o.b === 'gym' || (o.a === 'cross' && o.b === 'east') ? 1.5 : 2.95, host = o.a === 'av' ? 'av' : o.b === 'science' ? 'science' : o.a;
    const tint = o.b === 'gym' ? '#6a2c26' : o.flag === 'defeated' ? '#43574a' : o.a === 'class104' ? '#7d5a38' : o.flag === 'powered' ? '#40566c' : '#5a6458';
    for (const s of [0, 1]) {
      const h = s ? b - 0.035 : a + 0.035, w = o.w / 2 - 0.039, piv: RGB = ax === 'x' ? [c, 0, h] : [h, 0, c], at = ax === 'x' ? m4(c, 0, h, 0, -Math.PI / 2) : m4(h, 0, c);
      const part = new P.Shape(host, 'metal', `door:${o.a}-${o.b}:${s}`), pane = new P.Shape(host, 'atlas', 'pane'); P.doorLeaf(k => k === 'atlas' ? pane : part, this.art, s ? -1 : 1, w, DOOR_H - 0.04, tint, o.flag !== 'revealed');
      xform(part, 0, at); xform(pane, 0, at); this.cubes.add(host, [part, pane].map(p => ({ p, a: 0, b: count(p) }))); this.parts.push(part); this.group.add(part.finish(this.material(host, 'metal'), piv), pane.finish(this.material(host, 'atlas'), piv)); part.mesh.attach(pane.mesh);
      const open = (s ? 1 : -1) * dir * flat * (ax === 'x' ? 1 : -1);
      this.leaves.push({ part, open: o, swing: open, k: 0, obj: part.mesh });
    }
  }
  private service() {
    const { z, w } = servicePassage, p = this.g('west', 'paint'), a = z - w / 2, b = z + w / 2, dark = { color: '#1a1d1c', seg: 0.5 };
    p.quad([8.3, 0, b], [0, 0, -w], [0, 2.15, 0], dark); p.quad([8.3, 0, a], [1.75, 0, 0], [0, 2.15, 0], dark); p.quad([10.05, 0, b], [-1.75, 0, 0], [0, 2.15, 0], dark); p.quad([8.3, 0.004, b], [1.75, 0, 0], [0, 0, -w], dark); p.quad([8.3, 2.15, a], [1.75, 0, 0], [0, 0, w], dark);
    for (const [q, r] of [[a - 0.08, a], [b, b + 0.08]]) p.box(10.05, 0, q, 10.09, 2.23, r, { color: '#2b2f2c' }); p.box(10.05, 2.15, a, 10.09, 2.23, b, { color: '#2b2f2c' });
    const part = this.move('west', 'metal', 'service', [10.04, 0, a], new THREE.Matrix4(), g => { const q = g('metal'); rbox(q, 10.01, 0.01, a + 0.004, 10.055, 2.14, b - 0.004, { color: '#697066' }); rbox(q, 10.055, 0.95, b - 0.2, 10.07, 1.15, b - 0.12, { color: '#a8a493', r: 0.003 }); q.rod([10.06, 1.05, b - 0.16], [10.12, 1.05, b - 0.16], 0.012, { color: '#a8a493' }); q.rod([10.11, 1.05, b - 0.16], [10.11, 1.05, b - 0.28], 0.011, { color: '#a8a493' }); for (let y = 0.3; y < 0.8; y += 0.07) { q.quad([10.056, y, b - 0.22], [0, 0, a - b + 0.44], [0.022, 0.05, 0], { color: '#5c635a', seg: 9 }); q.quad([10.0565, y + 0.05, b - 0.22], [0, 0, a - b + 0.44], [0, 0.018, 0], { color: '#101110', seg: 9 }); } for (const y of [0.3, 1.1, 1.9]) q.rod([10.058, y, a + 0.01], [10.058, y + 0.1, a + 0.01], 0.012, { color: '#84827a' }); });
    this.passage = { part, open: null, swing: -1.75, k: 0, obj: part.mesh };
    this.span(this.g('west', 'atlas'), 'west', 'w', a + 0.2, b - 0.2, 2.3, 2.42, { uv: this.atlas.uv('hazard'), off: 0.01 });
  }

  // ------------------------------------------------------------------ hiding cabinets
  private cabinet(id: LockerId) {
    const l = lockers[id], b = l.box, room = l.room, p = this.g(room, 'metal'), f = [-Math.sin(l.face), -Math.cos(l.face)]; // outward
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, X = Math.abs(f[0]) > 0.5, W = 0.42, D = 0.36, TT = b.y1;
    // local frame: s along the front, d outward
    const box = (q: Part, s0: number, y0: number, d0: number, s1: number, y1: number, d1: number, k: Opt) => {
      const sx = X ? 0 : 1, a = [cx + (X ? f[0] * d0 : s0 * sx), cz + (X ? s0 : f[1] * d0)], c = [cx + (X ? f[0] * d1 : s1), cz + (X ? s1 : f[1] * d1)];
      q.box(Math.min(a[0], c[0]), y0, Math.min(a[1], c[1]), Math.max(a[0], c[0]), y1, Math.max(a[1], c[1]), k);
    };
    const teal = '#55736a', bare = '#8f8c80', panels: [number, number, number, number, number, number][] = [[-W, 0, -D, -W + 0.025, TT, D], [W - 0.025, 0, -D, W, TT, D], [-W, 0, -D, W, TT, -D + 0.02], [-W, TT - 0.03, -D, W, TT, D], [-W, 0, -D, W, 0.07, D]];
    for (const q of panels) { box(p, ...q, { color: teal, seg: 0.35 }); const a = f, s = [cx + (X ? a[0] * q[2] : q[0]), cz + (X ? q[0] : a[1] * q[2]), cx + (X ? a[0] * q[5] : q[3]), cz + (X ? q[3] : a[1] * q[5])]; this.baker.occ.push({ x0: Math.min(s[0], s[2]), x1: Math.max(s[0], s[2]), z0: Math.min(s[1], s[3]), z1: Math.max(s[1], s[3]), y0: q[1], y1: q[4], tag: 'cab' }); }
    // chipped edges
    for (const [s, y, h] of [[-W - 0.002, 0.1, 0.3], [W - 0.03, 1.3, 0.22], [-W - 0.002, 1.7, 0.2], [W - 0.03, 0.2, 0.16]]) box(p, s, y, D - 0.03, s + 0.034, y + h, D + 0.003, { color: bare });
    const piv: RGB = X ? [cx + f[0] * D, 0, cz - W + 0.03] : [cx - W + 0.03, 0, cz + f[1] * D];
    const front = (q: Part) => {
      const d0 = D - 0.025, d1 = D, k = { color: teal, seg: 0.4 };
      box(q, -W + 0.03, 0.08, d0, -W + 0.09, TT - 0.04, d1, k); box(q, W - 0.09, 0.08, d0, W - 0.03, TT - 0.04, d1, k); box(q, -W + 0.09, 0.08, d0, W - 0.09, 0.16, d1, k); box(q, -W + 0.09, TT - 0.1, d0, W - 0.09, TT - 0.04, d1, k); box(q, -W + 0.09, 0.98, d0, W - 0.09, 1.03, d1, k);
      for (let y = 0.2; y < TT - 0.12; y += 0.082) { if (y > 0.93 && y < 1.05) continue; // slats, tilted down and out
        const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(X ? 0 : 1, 0, X ? 1 : 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(f[0], 0, f[1])).setPosition(cx + f[0] * (D - 0.013), y, cz + f[1] * (D - 0.013));
        const g = new THREE.BoxGeometry(2 * W - 0.18, 0.007, 0.034, 3, 1, 1); g.rotateX(0.5); if (m.determinant() < 0) { const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, t); } } q.geo(g, m, { color: '#61827a' }); }
      for (const [s, y, w, h] of [[-0.3, 0.09, 0.14, 0.05], [0.1, 1.96, 0.2, 0.03], [W - 0.088, 0.7, 0.05, 0.16], [W - 0.085, 1.18, 0.04, 0.1]]) box(q, s, y, D, s + w, y + h, D + 0.002, { color: bare });
    };
    const part = this.dyn(room, 'metal', id, piv, front);
    const hs = W - 0.06, hp: RGB = X ? [cx + f[0] * (D + 0.01), 1.12, cz + hs] : [cx + hs, 1.12, cz + f[1] * (D + 0.01)];
    const handle = this.dyn(room, 'metal', id + ':handle', hp, q => { const at = (s: number, y: number, d: number): RGB => X ? [cx + f[0] * d, y, cz + s] : [cx + s, y, cz + f[1] * d]; const k = { color: '#c99a3e', n: 9 };
      q.rod(at(hs, 1.12, D), at(hs, 1.12, D + 0.05), 0.016, k); q.rod(at(hs, 1.12, D + 0.05), at(hs - 0.07, 1.1, D + 0.055), 0.013, k); q.rod(at(hs - 0.07, 1.1, D + 0.055), at(hs - 0.15, 1.045, D + 0.045), 0.012, k); });
    part.mesh.attach(handle.mesh);
    // outward swing sign: hinge at the low-s side
    const swing = X ? (f[0] > 0 ? 1 : -1) * 1.75 : (f[1] > 0 ? -1 : 1) * 1.75;
    this.cabs[id] = { part, handle, t: 9, rattle: 0, swing };
    // a little spill so the cover can be found in the dark
    this.baker.lights.push({ p: [cx + f[0] * 1.0, 2.75, cz + f[1] * 1.0], c: [1, 0.78, 0.45], i: 0.8, r: 3.4, rooms: [room] });
    const L = l.stand; this.decalFlat(room, 'hazard', L.x - f[0] * 0.28, L.z - f[1] * 0.28, X ? 0.1 : 0.8, X ? 0.8 : 0.1);
  }

  // ------------------------------------------------------------------ rooms
  private room104() {
    const R = 'class104' as const, b = this.baker;
    this.wins.filter(q => q.room === R).forEach((q, i) => this.windowFrame(q, [0.3, 0.2, 0.52][i]));
    const d: RGB = [-1, 0.52, 0.22], l = Math.hypot(...d), day = (c: LightCtx) => !powered(c);
    b.lights.push({ p: [0, 1.8, 5], c: [1, 0.7, 0.32], i: 1.5, r: 99, rooms: [R], on: day, sun: { dir: sc(d, 1 / l), plane: 0, holes: this.wins.filter(q => q.room === R).flatMap(q => { const m = (q.a + q.b) / 2; return [[q.a, q.y0, m - 0.03, q.y1], [m + 0.03, q.y0, q.b, q.y1]] as [number, number, number, number][]; }) } });
    for (const z of [2.3, 5, 7.7]) b.lights.push({ p: [0.35, 1.9, z], c: [1, 0.84, 0.55], i: 0.85, r: 8, on: day }, { p: [0.35, 1.9, z], c: [0.4, 0.55, 0.85], i: 0.55, r: 8, on: powered });
    b.lights.push({ p: [7.3, 1.7, 0.7], c: [1, 0.93, 0.72], i: 0.7, r: 5, rooms: [R] });
    this.fixture(R, 3.3, 5.1, { dead: true }); this.fixture(R, 6.9, 8.1, { c: TUBE, i: 0.8, r: 6 }); this.fixture(R, 3.3, 8.1, { dead: true }); this.fixture(R, 6.9, 3.3, { dead: true }); this.missingTile(R, 8, 10, 3);
    // blackboard in an oak frame, chalk rail, dusters
    this.span(this.g(R, 'board'), R, 'n', 0.9, 8.3, 0.87, 2.53, { off: 0.02, uv: [0, 0, 1, 1], seg: 0.4 });
    this.wall(R, 'n', 4.6, 1.7, g => { const q = g('wood'), c = '#6f4826'; for (const [x0, y0, x1, y1, D] of [[-3.76, 0.83, 3.76, 0.9, 0.032], [-3.76, -0.9, 3.76, -0.83, 0.032], [-3.76, -0.83, -3.69, 0.83, 0.032], [3.69, -0.83, 3.76, 0.83, 0.032], [-3.7, -0.925, 3.7, -0.9, 0.12]]) rbox(q, x0, y0, 0, x1, y1, D, { color: c, grain: x1 - x0 > 1 ? 0 : 1, r: 0.008, skip: 'n' }); rbox(q, -3.7, -0.905, 0.11, 3.7, -0.885, 0.125, { color: c, grain: 0 });
      for (const [x, c2, n] of [[-3.1, '#e6e3d8', 0.08], [-2.98, '#d9bf62', 0.05], [-2, '#e6e3d8', 0.06], [-0.5, '#c98484', 0.07]] as const) g('paint').rod([x, -0.893, 0.07], [x + n, -0.893, 0.075], 0.006, { color: c2, n: 7 }); for (const x of [-1.4, 1.2]) { rbox(g('wood'), x, -0.885, 0.04, x + 0.13, -0.865, 0.095, { color: '#8a6238', grain: 0 }); rbox(g('paint'), x + 0.003, -0.9, 0.043, x + 0.127, -0.883, 0.092, { color: '#5e5c55' }); } });
    this.wall(R, 'n', 3.6, 2.93, g => { const q = g('metal'); q.geo(new THREE.TorusGeometry(0.305, 0.022, 8, 40), m4(0, 0, 0.03), { color: '#1f1c1a' }); }); this.decal(R, 'n', 'clock', 3.6, 2.93, 0.6, 0.6, { off: 0.03 });
    this.wall(R, 'n', 1.25, 3.06, g => { g('wood').rod([0, 0.06, 0], [0.1, 0.24, 0.5], 0.01, { color: '#8a6238' }); P.ball(g('metal'), 0.1, 0.24, 0.5, 0.018, { color: '#b8963e', n: 8 }); P.shell(g('atlas'), (u, v) => [0.0 + 0.1 * u + (1 - v) * 0.02, 0.06 + 0.17 * u - (1 - v) * 0.42 - 0.03 * Math.sin(u * 7) * (1 - v), 0.02 + 0.45 * u + 0.035 * Math.sin(u * 11) * (1.2 - v)], 12, 5, 0.003, { uv: this.art('flag') }); });
    this.decal(R, 'n', 'sign104', 8.9, 2.95, 0.55, 0.32);
    // teacher's desk
    const t = furniture.find(q => q.tag === 'teacherDesk')!; this.put(R, new THREE.Matrix4(), g => P.teacherDesk(g, t.x0, t.z0, t.x1, t.z1)); this.g(R, 'wood').quad([t.x0 - 0.008, 0.7808, t.z1 + 0.008], [0, 0, t.z0 - t.z1 - 0.016], [t.x1 - t.x0 + 0.016, 0, 0].map(v => v) as RGB, { color: '#8a5a34', seg: 0.16, uv: [0, 0, 0.9, 1.8] });
    this.put(R, m4(2.05, 0.78, 2.55, 0, 0.12), g => P.stack(g, 4, 5)); this.put(R, m4(1.78, 0.78, 2.3, 0, 0.4), g => P.globe(g, this.art)); this.put(R, m4(3.15, 0.78, 2.42), g => { P.mug(g, '#3c5558'); for (let i = 0; i < 4; i++) g('paint').rod([0.005, 0.03, 0], [0.02 - i * 0.02, 0.17 + i * 0.008, -0.02 + i * 0.014], 0.0042, { color: ['#b98f34', '#8e3226', '#d8d2c0', '#365a7c'][i], n: 6 }); });
    this.put(R, m4(2.9, 0.78, 2.62), g => { P.ball(g('paint'), 0, 0.045, 0, [0.05, 0.046, 0.05], { color: '#8e2a20', n: 14 }); g('paint').rod([0, 0.085, 0], [0.008, 0.115, 0.004], 0.0035, { color: '#3a2a10', n: 5 }); }); this.put(R, m4(2.55, 0.78, 2.6, 0, -0.1), g => { const a = g('atlas'); a.quad([-0.15, 0.004, 0.2], [0.3, 0, 0], [0, 0, -0.39], { uv: this.art('sheet7'), seg: 9 }); rbox(g('wood'), -0.17, 0, -0.215, 0.17, 0.0035, 0.215, { color: '#5a3c22' }); rbox(g('metal'), -0.05, 0.004, -0.21, 0.05, 0.016, -0.18, { color: '#a7a9a4' }); });
    this.put(R, m4(2.6, 0.78, 2.9), g => { rbox(g('wood'), -0.17, 0, -0.025, 0.17, 0.055, 0.02, { color: '#4a2c16', grain: 0 }); g('paint').quad([0.15, 0.01, -0.0255], [-0.3, 0, 0], [0, 0.036, 0], { color: '#b89a4e', seg: 9 }); });
    // student desks
    const cols = ['#8a5638', '#4b6677', '#8f7540', '#5f6b4c', '#7a4446', '#4b6677'];
    furniture.filter(q => q.tag.startsWith('desk:')).forEach((q, i) => {
      const x = (q.x0 + q.x1) / 2, z = (q.z0 + q.z1) / 2, yaw = [0.03, 0, -0.04, 0.05, -0.06, 0.02][i]; b.occ.push({ ...q, y0: 0.56 }); this.put(R, m4(x, 0, z, 0, yaw), g => P.desk(g, this.art, i + 1)); const top = this.g(R, 'wood'), n0 = count(top); top.quad([-0.352, 0.7404, 0.252], [0, 0, -0.504], [0.704, 0, 0], { color: '#b98e58', seg: 0.12, uv: [i * 0.3, 0, i * 0.3 + 0.5, 0.7] }); xform(top, n0, m4(x, 0, z, 0, yaw));
      if (i !== 1) this.put(R, m4(x, 0, i === 2 ? FRIEND_SEATS.june.z : z + 0.36, 0, i === 2 ? 0 : -yaw * 2), g => P.chair(g('metal'), cols[i]));
      if (i < 3) this.put(R, m4(x - 0.05, 0.742, z, 0, 0.12 - i * 0.1), g => { rbox(g('paint'), -0.15, 0, -0.105, 0.15, 0.009, 0.105, { color: '#cfc8b2', r: 0.002 }); g('atlas').quad([-0.145, 0.0098, 0.1], [0.14, 0, 0], [0, 0, -0.2], { uv: this.art('sheet0'), seg: 9 }); g('atlas').quad([0.005, 0.0098, 0.1], [0.14, 0, 0], [0, 0, -0.2], { uv: this.art('sheet5'), seg: 9 }); g('paint').rod([0.19, 0.006, -0.08], [0.17, 0.006, 0.08], 0.004, { color: '#b98f34', n: 6 }); });
    });
    this.put(R, m4(9.6, 0, 0.45), g => P.bin(g)); this.put(R, m4(7.1, 2.89, 5.5), g => P.projector(g, b.emitter([3, 2.7, 2])));
    // the walls people stop seeing
    this.wall(R, 'e', 3.2, 2.62, g => { rbox(g('metal'), -1.2, -0.02, 0, 1.2, 0.05, 0.07, { color: '#6c6a5e', r: 0.02 }); P.shell(g('atlas'), (u, v) => [(u - 0.5) * 2.3, -(1 - v) * 1.45, 0.035 + 0.01 * Math.sin(u * 8) * (1 - v)], 12, 2, 0.003, { uv: this.art('map') }); g('wood').rod([-1.17, -1.46, 0.04], [1.17, -1.46, 0.04], 0.014, { color: '#5a3a20' }); });
    this.decal(R, 'e', 'pHang', 5.1, 1.75, 0.62, 0.87); this.decal(R, 's', 'pListen', 2, 1.85, 0.75, 1.05); this.board4(R, 's', 5, 1.8, 2.1, 1.25, 3, 15); this.decal(R, 's', 'periodic', 8, 1.9, 2, 1.17, { frame: '#3a3a36' }); this.decal(R, 'e', 'draw1', 9.3, 1.75, 0.36, 0.46); this.decal(R, 'e', 'plan', 9.35, 1.28, 0.3, 0.225, { frame: '#5b1f1a' });
    for (const z of [1.55, 4.25, 6.95]) this.put(R, m4(0.05, 0, z + 1.5, 0, Math.PI / 2), g => P.radiator(g, 1.5)); this.pipe(R, [[0.09, 0.09, 0.2], [0.09, 0.09, 9.8]], 0.018, '#8a8470');
  }
  private halls() {
    const b = this.baker, dirt = '#8a8676';
    // ---- west hall
    this.fixture('west', 12, 3.3, { i: 2, r: 7 }); this.fixture('west', 12, 8.1, { dead: true }); this.fixture('west', 12, 11.7, { i: 2.2, r: 7.5 }); this.fixture('west', 12, 16.5, { dead: true }); this.fixture('west', 12, 20.7, { c: [1, 0.86, 0.62], i: 1.3, r: 6 }); this.missingTile('west', 20, 15, 5); this.missingTile('west', 18, 29, 2);
    this.hallLockers('west', 'w', 0.3, 4.9, '#7c5243'); this.hallLockers('west', 'w', 9.2, 12.3, '#7c5243'); this.hallLockers('west', 'e', 4.5, 10.1, '#8c7a4c'); this.hallLockers('west', 'e', 14, 16.9, '#8c7a4c'); this.hallLockers('west', 'e', 21.3, 23.7, '#8c7a4c'); this.hallLockers('west', 'e', 0.3, 1.7, '#8c7a4c');
    this.wall('west', 'w', 20.4, 0, g => P.trophyCase(g, this.art, 3.0, b.emitter([2.4, 1.7, 0.9]))); b.lights.push({ p: [10.75, 2.3, 20.4], c: WARM, i: 1.1, r: 4, rooms: ['west'] });
    this.wall('west', 'w', 17.6, 0, g => P.fountain(g)); this.wall('west', 'e', 17.42, 0.75, g => P.extinguisher(g, this.art)); this.decal('west', 'e', 'plan', 20.6, 1.6, 0.5, 0.375, { frame: '#5b1f1a' });
    this.wall('west', 'w', 8.55, 2.75, g => { const m = g('metal'); m.rod([0, 0, 0], [0, 0, 0.05], 0.05, { color: '#3a3a38', n: 14 }); P.lathe(m, [[0.125, 0], [0.12, 0.02], [0.08, 0.045], [0, 0.055]], 0, 0, 0, { color: '#8a241c', n: 22 }); xform(m, count(m) - 23 * 4, m4(0, 0, 0.05, Math.PI / 2)); });
    this.decal('west', 'w', 'pDance', 14.6, 1.7, 0.62, 0.87); this.board4('west', 'n', 12, 1.75, 2.1, 1.3, 11, 16); this.decal('west', 'n', 'pMissing', 13.5, 1.7, 0.5, 0.7); this.decal('west', 'w', 'pListen', 23, 1.7, 0.6, 0.84);
    const lib = b.emitter(c => toLibrary(c) ? [2.5, 2, 1.2] : [0.95, 0.75, 0.45]); this.light('west', 'e', 'book', 3, 2.96, 2.2, 0.86, lib);
    b.lights.push({ p: [13.2, 2.6, 3], c: WARM, i: 0.9, r: 5, rooms: ['west'] }, { p: [13.1, 2.4, 3], c: WARM, i: 1.9, r: 6, rooms: ['west'], on: toLibrary }, { p: [13.7, 1.0, 3], c: WARM, i: 0.8, r: 3.5, rooms: ['west'], on: toLibrary });
    this.decal('west', 'w', 'sign104', 5.7, 2.05, 0.5, 0.3); const gymSign = b.emitter(c => toGym(c) ? [2.5, 2.1, 1.7] : [0.5, 0.42, 0.36]); this.light('west', 's', 'signGym', 12, 2.97, 1.9, 0.66, gymSign);
    this.pipe('west', [[10.35, 3.2, 0.1], [10.35, 3.2, 23.9]], 0.05, dirt); this.pipe('west', [[10.5, 3.27, 0.1], [10.5, 3.27, 23.9]], 0.028, '#7a4634'); this.pipe('west', [[13.72, 3.3, 0.1], [13.72, 3.3, 23.9]], 0.016, '#77766e'); this.pipe('west', [[13.72, 3.3, 11], [13.93, 3.3, 11], [13.93, 2.68, 11]], 0.014, '#77766e');
    b.lights.push({ p: [12, 2.4, 23.4], c: RED, i: 0.55, r: 4.5, rooms: ['west'], on: c => !toGym(c) }, { p: [12, 2.6, 23.0], c: [1, 0.74, 0.38], i: 2.6, r: 6.5, rooms: ['west'], on: toGym });
    this.hang('west', 'signScience', 'signScienceR', 12, 14.2, 1.9, 0.42, 'z', 2.72, b.emitter(c => toScience(c) ? [2, 2.1, 2.3] : powered(c) ? [0.8, 0.85, 0.9] : [0.12, 0.13, 0.15]));
    // ---- cross hall
    this.fixture('cross', 17.1, 12, { alongX: true, i: 1.5, r: 6.5, c: COOL }); this.fixture('cross', 21.3, 12, { dead: true, alongX: true }); this.fixture('cross', 25.2, 12, { alongX: true, i: 1.9, r: 7, c: COOL, on: powered }); this.missingTile('cross', 37, 18, 4);
    this.hallLockers('cross', 'n', 21, 27.6, '#626b56'); this.hallLockers('cross', 's', 14.4, 18.6, '#626b56'); this.wall('cross', 'n', 20.25, 0.75, g => P.extinguisher(g, this.art));
    ['draw1', 'draw2', 'draw3', 'draw4'].forEach((d, i) => this.wall('cross', 's', 23.8 - i * 0.95, 1.7, g => { rbox(g('wood'), -0.36, -0.44, 0, 0.36, 0.44, 0.018, { color: '#4a3422', skip: 'n' }); g('atlas').quad([-0.31, -0.39, 0.0186], [0.62, 0, 0], [0, 0.78, 0], { uv: this.art(d), seg: 9 }); })); this.board4('cross', 's', 26.2, 1.75, 1.7, 1.1, 23, 12); b.lights.push({ p: [22.4, 2.7, 13], c: WARM, i: 0.75, r: 3.6, rooms: ['cross'] });
    this.light('cross', 'n', 'book', 18, 2.92, 1.7, 0.66, lib); b.lights.push({ p: [18, 2.5, 10.8], c: WARM, i: 1.7, r: 5, rooms: ['cross'], on: toLibrary });
    b.lights.push({ p: [27.3, 2.6, 12], c: RED, i: 0.4, r: 4, rooms: ['cross'], on: c => !powered(c) }, { p: [27.2, 2.6, 12], c: COOL, i: 1.5, r: 5, rooms: ['cross'], on: toScience }); this.decal('cross', 'n', 'pHang', 15.6, 1.7, 0.6, 0.84); this.pipe('cross', [[14.1, 3.22, 13.7], [27.9, 3.22, 13.7]], 0.045, dirt); this.pipe('cross', [[14.1, 3.3, 13.55], [27.9, 3.3, 13.55]], 0.016, '#77766e');
    this.hang('cross', 'signScience', 'signScienceR', 26.6, 12, 1.9, 0.42, 'x', 2.72, b.emitter(c => toScience(c) ? [2, 2.1, 2.3] : powered(c) ? [0.8, 0.85, 0.9] : [0.1, 0.11, 0.13]));
    // ---- east hall
    const blueSign = b.emitter(c => toScience(c) ? [2.1, 2.2, 2.4] : powered(c) ? [0.7, 0.75, 0.8] : [0.1, 0.12, 0.15]);
    this.windowFrame(this.wins.find(w => w.room === 'east')!, 0.24);
    this.fixture('east', 30, 12.3, { c: COOL, i: 1.7, r: 6.5, on: powered }); this.fixture('east', 30, 17.1, { c: COOL, i: 1.5, r: 6, on: powered }); this.fixture('east', 30, 21.9, { dead: true }); this.missingTile('east', 48, 22, 5); this.missingTile('east', 51, 32, 2);
    b.lights.push({ p: [31.6, 1.8, 21.5], c: [1, 0.8, 0.55], i: 0.8, r: 5, on: c => !powered(c) }, { p: [31.6, 1.8, 21.5], c: [0.45, 0.6, 0.95], i: 0.7, r: 5, on: powered }, { p: [30, 2.4, 23.4], c: RED, i: 0.6, r: 4.5, rooms: ['east'], on: c => !toGym(c) }, { p: [30, 2.6, 23.0], c: [1, 0.74, 0.38], i: 2.6, r: 6.5, rooms: ['east'], on: toGym }, { p: [28.6, 2.6, 19], c: ICE, i: 1.1, r: 4.5, on: powered, rooms: ['east'] }, { p: [28.8, 2.5, 19], c: COOL, i: 2.1, r: 6, on: toScience, rooms: ['east'] });
    this.light('east', 'w', 'signSci', 19, 2.92, 1.95, 0.55, blueSign); this.hang('east', 'signScienceR', 'signScience', 30, 15, 1.9, 0.42, 'z', 2.72, blueSign);
    this.hallLockers('east', 'e', 10.4, 14.7, '#566575'); this.hallLockers('east', 'e', 17.2, 20, '#566575'); this.hallLockers('east', 'w', 13.9, 17.2, '#566575'); this.hallLockers('east', 'w', 21, 23.6, '#566575'); this.wall('east', 'w', 17.6, 0.75, g => P.extinguisher(g, this.art));
    for (let i = 0; i < 4; i++) this.decal('east', 'n', 'pMissing', 28.42 + i * 0.13, 1.6 + (i % 2) * 0.3, 0.3, 0.42, { off: 0.012 + i * 0.002 }); this.decal('east', 'w', 'pMissing', 13.75, 1.7, 0.34, 0.48); for (let i = 0; i < 3; i++) this.decal('east', 'e', 'pMissing', 22.75 + i * 0.4, 1.7, 0.36, 0.5); this.light('east', 's', 'signGym', 30, 2.97, 1.9, 0.66, gymSign);
    this.pipe('east', [[31.65, 3.2, 10.1], [31.65, 3.2, 23.9]], 0.05, '#7a8088'); this.pipe('east', [[31.5, 3.28, 10.1], [31.5, 3.28, 23.9]], 0.026, '#7a4634'); this.pipe('east', [[28.25, 3.3, 10.1], [28.25, 3.3, 23.9]], 0.016, '#77766e'); this.put('east', m4(31.95, 0, 20.85, 0, -Math.PI / 2), g => P.radiator(g, 1.3));
  }
  /** Illuminated sign in a shallow steel box. */
  private light(room: RoomId, side: Side, name: AtlasName, a: number, y: number, w: number, h: number, emit: number) {
    this.wall(room, side, a, y, g => { const m = g('metal'); rbox(m, -w / 2 - 0.035, -h / 2 - 0.035, 0, w / 2 + 0.035, h / 2 + 0.035, 0.085, { color: '#2a2c2d', r: 0.012, skip: 'n' }); for (const [x0, y0, x1, y1] of [[-w / 2 - 0.035, h / 2, w / 2 + 0.035, h / 2 + 0.035], [-w / 2 - 0.035, -h / 2 - 0.035, w / 2 + 0.035, -h / 2], [-w / 2 - 0.035, -h / 2, -w / 2, h / 2], [w / 2, -h / 2, w / 2 + 0.035, h / 2]]) rbox(m, x0, y0, 0.08, x1, y1, 0.1, { color: '#3b3e40', r: 0.006, skip: 'n' }); g('atlas').quad([-w / 2, -h / 2, 0.087], [w, 0, 0], [0, h, 0], { uv: this.art(name), emit, seg: 9 }); });
  }
  private library() {
    const R = 'library' as const, b = this.baker, dark = '#553520', low = this.q === 'low', row = (i: number) => (['books0', 'books1', 'books2', 'books3'] as const)[Math.abs(i) % 4];
    /** One bay, 0..u wide, back at z = 0. */
    const bay = (g: Get, u: number, D: number, rows: number, gap: number, y0: number, seed: number, last: boolean, sam = -1) => {
      const w = g('wood'), top = y0 + rows * gap; for (const x of last ? [0, u] : [0]) rbox(w, x - 0.02, 0.0, 0, x + 0.02, top + 0.02, D, { color: dark, r: 0.005, skip: 'nb' }); w.quad([0, y0, 0.006], [u, 0, 0], [0, top - y0, 0], { color: '#24160c', seg: 9, uv: [0, 0, u, 2] });
      for (let y = 0; y < rows; y++) { const Y = y0 + y * gap; rbox(w, 0.02, Y, 0.004, u - 0.02, Y + 0.024, D - 0.006, { color: shade('#6f4729', 0.92 + (seed * 7 + y * 3) % 5 * 0.03), grain: 0, r: 0.004, skip: 'nwe' });
        if (low) { g('atlas').quad([0.02, Y + 0.024, D - 0.02], [u - 0.04, 0, 0], [0, gap - 0.03, 0], { uv: this.art(y === sam ? 'booksSam' : row(seed + y * 5)), seg: 9 }); continue; }
        const q = g('atlas'), n = count(q); P.bookRow(() => q, this.art, 0.022, u - 0.022, gap - 0.04, D - 0.004, seed * 31 + y * 7 + 3, y === sam); xform(q, n, m4(0, Y + 0.024, 0)); }
    };
    const wallCase = (side: Side, a: number, z: number, seed: number) => { const n = Math.max(1, Math.round((z - a) / 1.15)), u = (z - a) / n; // `flip`: on the far sides local x runs against world a
      for (let i = 0; i < n; i++) this.put(R, this.on(R, side, side === 's' || side === 'w' ? z - i * u : a + i * u, 0), g => bay(g, u, 0.12, 5, 0.43, 0.12, seed * 10 + i, i === n - 1));
      this.wall(R, side, (a + z) / 2, 0, g => { const w = g('wood'), h = (z - a) / 2; rbox(w, -h - 0.04, 2.29, 0, h + 0.04, 2.36, 0.15, { color: '#6a4327', grain: 0, r: 0.012, skip: 'n' }); rbox(w, -h - 0.02, 0, 0, h + 0.02, 0.12, 0.13, { color: '#38220f', grain: 0, skip: 'n' }); }); };
    wallCase('n', 14.3, 17.7, 0); wallCase('n', 19.3, 27.8, 2); wallCase('w', 4.4, 9.8, 1); wallCase('s', 14.3, 16.7, 3); wallCase('s', 19.4, 24.3, 1); wallCase('e', 0.3, 4.6, 2); wallCase('e', 7.4, 9.8, 0);
    cover.filter(c => c.tag.includes('library')).forEach((c, ci) => {
      const { x0, x1, z0, z1, y1 } = c, n = 4, u = (z1 - z0) / n, D = (x1 - x0) / 2;
      for (let i = 0; i < n; i++) { this.put(R, m4((x0 + x1) / 2, 0, z1 - i * u, 0, Math.PI / 2), g => bay(g, u, D, 5, 0.42, 0.12, ci * 100 + i, i === n - 1, ci === 0 && i === 2 ? 3 : -1)); this.put(R, m4((x0 + x1) / 2, 0, z0 + i * u, 0, -Math.PI / 2), g => bay(g, u, D, 5, 0.42, 0.12, ci * 100 + 50 + i, i === n - 1)); }
      this.put(R, new THREE.Matrix4(), g => { const w = g('wood'); rbox(w, x0 - 0.015, y1 - 0.075, z0 - 0.02, x1 + 0.015, y1, z1 + 0.02, { color: '#6a4327', grain: 2, r: 0.012 }); for (const [a, e] of [[z0 - 0.005, z0 + 0.03], [z1 - 0.03, z1 + 0.005]]) { rbox(w, x0, 0, a, x1, y1 - 0.07, e, { color: dark, r: 0.008 }); const f = a < z0 ? a - 0.008 : e; for (const [p, q] of [[0.14, 1.0], [1.12, 2.1]]) rbox(w, x0 + 0.08, p, f, x1 - 0.08, q, f + 0.008, { color: '#6a4327', r: 0.004 }); } });
      // ankle-height strip light on the aisle side
      const e = b.emitter([1.15, 0.62, 0.2]), X = ci ? x0 - 0.012 : x1, zz = (z0 + z1) / 2; for (const dz of [-1.6, 0, 1.6]) { this.g(R, 'metal').box(X, 0.04, zz + dz - 0.16, X + 0.012, 0.1, zz + dz + 0.16, { color: '#4a4338' }); this.g(R, 'paint').box(ci ? X - 0.004 : X + 0.012, 0.055, zz + dz - 0.13, ci ? X : X + 0.016, 0.085, zz + dz + 0.13, { emit: e }); }
      for (const dz of [-1.6, 0, 1.6]) b.lights.push({ p: [ci ? x0 - 0.35 : x1 + 0.35, 0.22, zz + dz], c: WARM, i: 0.42, r: 3.2, rooms: [R] });
      this.sconce(R, (x0 + x1) / 2, 1.85, z0, 0, -1, { i: 1.5, r: 4.5 }); this.sconce(R, (x0 + x1) / 2, 1.85, z1, 0, 1, { i: 1.5, r: 4.5 });
      this.put(R, m4((x0 + x1) / 2, 1.4, z1 + 0.014), g => { rbox(g('metal'), -0.13, -0.06, 0, 0.13, 0.06, 0.008, { color: '#8f7436', r: 0.003 }); g('atlas').quad([-0.115, -0.047, 0.0085], [0.23, 0, 0], [0, 0.094, 0], { uv: this.art('label'), seg: 9 }); });
    });
    this.sconce(R, 23.8, 2.62, 0.05, 0, 1, { i: 1.4, r: 5 }); this.sconce(R, 27.95, 2.62, 3, -1, 0, { i: 1.2, r: 5 }); this.sconce(R, 14.05, 2.62, 7, 1, 0, { i: 1.2, r: 5 }); this.sconce(R, 21.8, 2.62, 9.95, 0, -1, { i: 1.2, r: 5 });
    this.fixture(R, 18.9, 5.1, { dead: true }); this.fixture(R, 24.9, 5.1, { c: [1, 0.85, 0.6], i: 1, r: 6 }); this.missingTile(R, 38, 4, 3);
    // card catalogue with the globe and the last books anyone returned
    this.wall(R, 's', 26.7, 0, g => P.cardCatalogue(g, this.art, 1.9)); this.put(R, m4(27.3, 1.335, 9.84, 0, 0.5), g => P.globe(g, this.art)); this.put(R, m4(26.1, 1.335, 9.83, 0, Math.PI / 2), g => P.stack(g, 3, 8)); this.decal(R, 's', 'pListen', 26.7, 2.25, 0.55, 0.77);
    this.light(R, 'e', 'signAV', 6, 2.93, 1.85, 0.555, b.emitter(c => toAV(c) ? [2.5, 2.1, 1.5] : c.facts.has('lessonDone') ? [0.8, 0.7, 0.5] : [0.3, 0.25, 0.2]));
    b.lights.push({ p: [27.2, 2.5, 6], c: [1, 0.78, 0.45], i: 2.4, r: 6.5, rooms: [R], on: toAV }, { p: [27.6, 1.0, 6], c: [1, 0.78, 0.45], i: 0.8, r: 3.5, rooms: [R], on: toAV });
  }
  private av() {
    const R = 'av' as const, b = this.baker, p = this.g(R, 'metal'), { x, z } = T3.recorder;
    this.windowFrame(this.wins.find(q => q.room === R)!, 0.2);
    this.put(R, m4(34, 0, 4), g => { const w = g('wood'), m = g('metal'); rbox(w, -0.72, 0.8, -0.37, 0.72, 0.85, 0.37, { color: '#7a5030', grain: 0, r: 0.01 }); rbox(m, -0.62, 0.05, -0.28, 0.62, 0.8, 0.28, { color: '#39322f', r: 0.012 }); rbox(m, -0.58, 0, -0.25, 0.58, 0.05, 0.25, { color: '#161413' }); for (const s of [-1, 0, 1]) { rbox(m, s * 0.41 - 0.19, 0.1, 0.28, s * 0.41 + 0.19, 0.74, 0.292, { color: '#4b413d', r: 0.006 }); rbox(m, s * 0.41 + 0.1, 0.38, 0.292, s * 0.41 + 0.125, 0.5, 0.312, { color: '#a59a80', r: 0.004 }); } });
    const e = b.emitter(c => powered(c) ? sc(ICE, 2) : [1.5, 0.5, 0.1]); this.put(R, m4(x, 0.85, z), g => P.recorder(g, [undefined, b.emitter([0.3, 0.02, 0.01]), e]));
    this.put(R, m4(x + 0.62, 0.85, z + 0.18, 0, 0.2), g => { rbox(g('paint'), -0.13, 0, -0.13, 0.13, 0.025, 0.13, { color: '#8a7234' }); g('metal').rod([0, 0.025, 0], [0, 0.04, 0], 0.1, { color: '#8d8f8c', n: 22 }); g('metal').rod([0, 0.026, 0], [0, 0.038, 0], 0.085, { color: '#1f1510', n: 22 }); }); // tape in its tray
    b.lights.push({ p: [34, 2.15, 4.4], c: AMBER, i: 1.7, r: 6 }); this.put(R, m4(34, 2.4, 4.4), g => { P.swingArmLamp(g, b.emitter([3, 2, 0.9]), '#6d3222'); g('metal').rod([0, 0.18, 0], [0, 1, 0], 0.006, { color: '#1a1a1a', n: 5 }); });
    this.put(R, m4(35.2, 0, 0.4), g => P.rack(g, this.art, b.emitter([0.95, 0.95, 0.95]), 2.2));
    // monitors: glass set in deep cabinets
    const screen = (z: number, em: number) => this.wall(R, 'e', z, 1.75, g => { const m = g('metal'); rbox(m, -0.54, -0.42, 0, 0.54, 0.42, 0.13, { color: '#1c1c1e', r: 0.02, skip: 'n' }); for (const [x0, y0, x1, y1] of [[-0.54, 0.33, 0.54, 0.42], [-0.54, -0.42, 0.54, -0.33], [-0.54, -0.33, -0.45, 0.33], [0.45, -0.33, 0.54, 0.33]]) rbox(m, x0, y0, 0.12, x1, y1, 0.165, { color: '#2a2a2d', r: 0.014, skip: 'n' }); P.shell(g('atlas'), (u, v) => [(u - 0.5) * 0.91, (v - 0.5) * 0.67, 0.135 + 0.022 * (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 2)], 10, 8, 0.002, { uv: this.art('monitor'), emit: em }); for (let i = 0; i < 4; i++) m.rod([0.28 + i * 0.06, -0.375, 0.16], [0.28 + i * 0.06, -0.375, 0.18], 0.014, { color: '#8a8a86', n: 10 }); });
    screen(3.4, b.emitter([1.2, 1.2, 1.2])); screen(4.6, b.emitter(c => powered(c) ? [1.2, 1.2, 1.2] : [0.25, 0.25, 0.25])); b.lights.push({ p: [35.4, 1.8, 3.9], c: ICE, i: 0.75, r: 4 });
    this.wall(R, 'e', 7.2, 1.5, g => { const m = g('metal'); rbox(m, -0.53, -0.62, 0, 0.53, 0.62, 0.1, { color: '#3a3d38', r: 0.01, skip: 'n' }); g('atlas').quad([-0.475, -0.56, 0.101], [0.95, 0, 0], [0, 1.12, 0], { uv: this.art('relay'), seg: 9 }); for (let y = 0; y < 5; y++) for (const x of [-0.26, 0.105]) { const Y = 0.29 - y * 0.147, o = y % 2 ? 0.06 : 0; rbox(m, x + 0.03 + o, Y - 0.045, 0.1, x + 0.085 + o, Y + 0.02, 0.135, { color: '#b5b09c', r: 0.006 }); } }); this.decal(R, 'e', 'hazard', 7.2, 2.25, 1.1, 0.12);
    [['#1c1c1c', 2.5], ['#5a2620', 2.62], ['#2a4058', 2.74]].forEach(([c, y]) => this.pipe(R, [[35.9, y as number, 0.5], [35.9, y as number, 9.6]], 0.018, c as string)); p.rod([35.9, 2.1, 7.2], [35.9, 2.7, 7.2], 0.03, { color: '#222' });
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) this.wall(R, 'w', 0.83 + i * 0.8, 0.83 + j * 0.8, g => { const q = g('paint'), c = (i + j) % 2 ? '#241f1e' : '#2f2826', n = 7, u = 0.7 / n; for (let k = 0; k < n; k++) { const t = -0.35 + k * u; if ((i + j) % 2) { q.quad([t, -0.35, 0.01], [u / 2, 0, 0.05], [0, 0.7, 0], { color: c, seg: 9 }); q.quad([t + u / 2, -0.35, 0.06], [u / 2, 0, -0.05], [0, 0.7, 0], { color: c, seg: 9 }); } else { q.quad([-0.35, t, 0.01], [0.7, 0, 0], [0, u / 2, 0.05], { color: c, seg: 9 }); q.quad([-0.35, t + u / 2, 0.06], [0.7, 0, 0], [0, u / 2, -0.05], { color: c, seg: 9 }); } } }); // wedge foam
    // shelf of tins, and the cable nobody taped down
    this.wall(R, 's', 32.5, 1.55, g => { const w = g('wood'), m = g('metal'), d = dice(6); for (const y of [0, 0.46]) { rbox(w, -0.85, y, 0, 0.85, y + 0.03, 0.2, { color: '#5e4029', grain: 0, skip: 'n' }); for (const s of [-0.7, 0.7]) rbox(m, s - 0.01, y - 0.12, 0, s + 0.01, y, 0.17, { color: '#4a4c4c' }); let q = -0.8; while (q < 0.72) { if (d.chance(0.25)) { const k = Math.min(3, 1 + Math.floor(d.f() * 3)); for (let i = 0; i < k; i++) m.rod([q + 0.1, y + 0.03 + i * 0.032, 0.1], [q + 0.1, y + 0.06 + i * 0.032, 0.1], 0.092, { color: d.pick(['#77787a', '#5a5d60', '#87857c']), n: 18 }); q += 0.22; } else { const t = d.r(0.02, 0.035); rbox(g('paint'), q, y + 0.03, 0.015, q + t, y + 0.03 + 0.2, 0.19, { color: d.pick(['#4a3a2c', '#2e3a42', '#6a5a3c', '#5a2a24', '#8a8270']), r: 0.002 }); q += t + 0.002; } } } });
    this.put(R, new THREE.Matrix4(), g => { tube(g('metal'), [[33.5, 0.01, 3.9], [32.9, 0.012, 3.3], [33.4, 0.012, 2.4], [34.4, 0.012, 2.6], [35.2, 0.02, 1.9]], 0.009, { color: '#141414', n: 5, seg: 26 }); tube(g('metal'), [[33.45, 0.01, 4.1], [32.6, 0.012, 4.0], [32.2, 0.012, 2.4], [33.8, 0.012, 1.6], [35.2, 0.02, 1.2]], 0.007, { color: '#3a1512', n: 5, seg: 26 }); });
    this.decal(R, 's', 'pListen', 34.4, 1.75, 0.6, 0.84); this.fixture(R, 32.1, 6.9, { c: [1, 0.8, 0.6], i: 1.1, r: 6 }); this.fixture(R, 30.3, 3.3, { dead: true }); this.missingTile(R, 57, 13, 4);
    this.light(R, 's', 'signSci', 30, 2.95, 1.7, 0.48, b.emitter(c => toScience(c) ? [2, 2.1, 2.3] : powered(c) ? [0.8, 0.85, 0.9] : [0.1, 0.12, 0.15])); b.lights.push({ p: [30, 2.5, 9.1], c: COOL, i: 1.7, r: 5, rooms: [R], on: toScience });
  }
  private science() {
    const R = 'science' as const, b = this.baker, at = this.g(R, 'atlas');
    this.fixture(R, 18.9, 16.5, { c: COOL, i: 1.5, r: 6 }); this.fixture(R, 23.1, 16.8, { c: COOL, i: 1.9, r: 6.5 }); this.fixture(R, 26.7, 20.1, { c: COOL, i: 1.2, r: 6, on: powered }); this.fixture(R, 16.5, 20.7, { dead: true }); this.missingTile(R, 40, 35, 4);
    // island bench: steel carcass, slate top, sinks, gas
    const c = cover.find(q => q.tag.includes('science'))!;
    for (let i = 0; i < 6; i++) this.put(R, m4(c.x0 + i, 0, (c.z0 + c.z1) / 2), g => { const m = g('metal'); rbox(m, 0.004, 0.1, -0.44, 0.996, 1.19, 0.44, { color: '#71868a', r: 0.006 }); rbox(m, 0.03, 0, -0.4, 0.97, 0.1, 0.4, { color: '#15191a' });
      for (const s of [-1, 1]) { const Z = (a: number, q: number): [number, number] => s > 0 ? [a, q] : [-q, -a], f = (x0: number, y0: number, x1: number, y1: number, d0: number, d1: number, col: string) => { const [z0, z1] = Z(d0, d1); rbox(m, x0, y0, z0, x1, y1, z1, { color: col, r: 0.006 }); }; f(0.04, 0.14, 0.96, 0.86, 0.44, 0.458, '#869a9c'); f(0.04, 0.89, 0.96, 1.14, 0.44, 0.458, '#869a9c'); const [h0, h1] = [s * 0.458, s * 0.49]; for (const [x0, y0, x1, y1] of [[0.4, 1.02, 0.6, 1.02], [0.88, 0.5, 0.88, 0.7]]) tube(m, [[x0, y0, h0], [x0, y0, h1], [x1, y1, h1], [x1, y1, h0]], 0.007, { color: '#b9beba', n: 6, smooth: false }); } });
    this.put(R, m4(21, 1.19, 18.5), g => { const m = g('metal'); rbox(m, -3.02, 0, -0.52, 3.02, 0.06, 0.52, { color: '#23282a', r: 0.01, grain: 0 }); });
    for (const x of [19.75, 22.75]) { this.put(R, m4(x, 1.25, 18.5), g => { const m = g('metal'); rbox(m, -0.36, 0, -0.27, 0.36, 0.006, 0.27, { color: '#9aa09e', r: 0.004 }); m.quad([-0.32, 0.0065, 0.23], [0.64, 0, 0], [0, 0, -0.46], { color: '#0f1314', seg: 9 }); m.quad([-0.32, 0.0068, -0.05], [0.64, 0, 0], [0, 0, -0.18], { color: '#3a4142', seg: 9 }); }); this.put(R, m4(x, 1.25, 18.26), g => P.tap(g)); }
    for (const x of [18.7, 21.3, 23.7]) this.put(R, m4(x, 1.25, 18.5, 0, 0.4), g => { const m = g('metal'); P.lathe(m, [[0.028, 0], [0.024, 0.02], [0.012, 0.03], [0.012, 0.11]], 0, 0, 0, { color: '#8a7a3e', n: 10 }); for (const s of [-1, 1]) { m.rod([0, 0.09, 0], [s * 0.075, 0.1, 0], 0.008, { color: '#a8954a', n: 7 }); m.rod([s * 0.075, 0.1, 0], [s * 0.11, 0.09, 0], 0.006, { r2: 0.004, color: '#a8954a', n: 7 }); rbox(m, s * 0.045 - 0.006, 0.1, -0.022, s * 0.045 + 0.006, 0.112, 0.022, { color: '#a08a1c' }); } });
    const wares: [number, number, number, 'erlen' | 'beaker' | 'round' | 'tube', string | undefined][] = [[18.35, 18.62, 1.25, 'erlen', '#3c8c6c'], [18.5, 18.32, 1, 'beaker', undefined], [20.5, 18.7, 1.5, 'erlen', '#2f5f9a'], [20.72, 18.55, 1.1, 'beaker', '#a8803a'], [20.62, 18.3, 1, 'erlen', undefined], [21.9, 18.25, 1.2, 'round', undefined], [22.05, 18.68, 1.1, 'beaker', '#8a3f5e'], [23.42, 18.72, 1.4, 'erlen', undefined], [23.6, 18.25, 1, 'beaker', undefined]];
    for (const [x, z, k, t, l] of wares) this.put(R, m4(x, 1.251, z), g => P.flask(g, 0, 0, 0, k, t, l)); this.put(R, m4(21.62, 1.25, 18.66, 0, 0.3), g => { const w = g('wood'); for (const y of [0.02, 0.1]) rbox(w, -0.13, y, -0.03, 0.13, y + 0.012, 0.03, { color: '#8a6238', grain: 0 }); for (const s of [-0.125, 0.115]) rbox(w, s, 0, -0.03, s + 0.012, 0.112, 0.03, { color: '#8a6238' }); for (let i = 0; i < 5; i++) P.flask(g, -0.09 + i * 0.045, 0.012, 0, 1, 'tube', i % 2 ? ['#a8803a', '#3c8c6c'][i >> 1] : undefined); });
    for (const [x, z, yaw] of [[19.15, 18.28, 0.4], [22.3, 18.35, 2.8]]) this.put(R, m4(x, 1.25, z, 0, yaw), g => P.microscope(g)); this.put(R, m4(20.95, 1.25, 18.42, 0, 0.5), g => P.skeleton(g));
    // caster pedestal and its broken dome
    this.put(R, m4(19, 0, 16), g => { const m = g('metal'); rbox(m, -0.35, 0.06, -0.35, 0.35, 0.88, 0.35, { color: '#4d5d62', r: 0.01 }); rbox(m, -0.32, 0, -0.32, 0.32, 0.06, 0.32, { color: '#141819' }); rbox(m, -0.4, 0.88, -0.4, 0.4, 0.95, 0.4, { color: '#272f33', r: 0.012 }); for (const x of [-0.31, 0.29]) for (const y of [0.12, 0.82]) m.rod([x + 0.01, y, 0.35], [x + 0.01, y, 0.356], 0.012, { color: '#8d9596', n: 8 }); });
    at.quad([18.8, 0.3, 16.355], [0.4, 0, 0], [0, 0.4, 0], { uv: this.atlas.uv('echo'), emit: b.emitter([0.9, 0.9, 0.9]) }); at.quad([19.355, 0.3, 16.2], [0, 0, -0.4], [0, 0.4, 0], { uv: this.atlas.uv('echo'), emit: b.emitter([0.9, 0.9, 0.9]) });
    const shards = (g: Get, f: (tri: (...v: number[]) => void) => void) => { const q = g('glass'); f((...v) => { const A = new THREE.Vector3(v[0], v[1], v[2]), B = new THREE.Vector3(v[3], v[4], v[5]).sub(A), C = new THREE.Vector3(v[6], v[7], v[8]).sub(A), n = B.clone().cross(C).normalize(); for (const s of [1, -1]) { const k = count(q); q.pos.push(...v); for (let i = 0; i < 3; i++) { q.nor.push(n.x * s, n.y * s, n.z * s); q.uv.push(0, 0); q.col.push(0.62, 0.85, 0.9); q.emit.push(-1); } q.idx.push(k, k + (s > 0 ? 1 : 2), k + (s > 0 ? 2 : 1)); } }); };
    this.put(R, new THREE.Matrix4(), g => shards(g, tri => { for (const [ax, az, dx, dz] of [[18.65, 16.35, 0.7, 0], [19.35, 16.35, 0, -0.7], [19.35, 15.65, -0.7, 0], [18.65, 15.65, 0, 0.7]]) { const hs = [0.62, 0.34, 0.5, 0.16, 0.4, 0.7]; for (let i = 0; i < 5; i++) { const s = i / 5, t = (i + 1) / 5, a = [ax + dx * s, az + dz * s], q = [ax + dx * t, az + dz * t], h = hs[(i + Math.round(ax * 10)) % 6], k = hs[(i + 1 + Math.round(ax * 10)) % 6]; tri(a[0], 0.95, a[1], q[0], 0.95, q[1], a[0], 0.95 + h, a[1]); tri(q[0], 0.95, q[1], q[0], 0.95 + k * 0.7, q[1], a[0], 0.95 + h, a[1]); } } }));
    this.put(R, new THREE.Matrix4(), g => { const d = dice(12); shards(g, tri => { for (let i = 0; i < 26; i++) { const a = d.r(0, 6.28), q = d.r(0.42, 1.0), x = 19 + Math.cos(a) * q, z = 16 + Math.sin(a) * q, s = d.r(0.015, 0.05); tri(x, 0.006, z, x + s, 0.006, z + d.r(-s, s), x + d.r(-s, s), 0.012, z + s); } }); });
    // safety glass over the driver drawer
    const G = 15.6, bx = [22.2, 23.8]; this.put(R, new THREE.Matrix4(), g => shards(g, tri => { tri(bx[0], 1.16, G, bx[1], 1.16, G, bx[1], 2.04, G); tri(bx[0], 1.16, G, bx[1], 2.04, G, bx[0], 2.04, G); for (const x of bx) { tri(x, 1.16, 14.7, x, 1.16, G, x, 2.04, G); tri(x, 1.16, 14.7, x, 2.04, G, x, 2.04, 14.7); } }));
    this.put(R, new THREE.Matrix4(), g => { const m = g('metal'), k = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: string, r = 0.008) => rbox(m, x0, y0, z0, x1, y1, z1, { color: col, r }); k(22.2, 0.06, 14.7, 23.8, 0.6, 15.6, '#4d5d62'); k(22.24, 0, 14.74, 23.76, 0.06, 15.56, '#141819'); k(22.2, 0.6, 14.7, 22.57, 1, 15.6, '#4d5d62'); k(23.43, 0.6, 14.7, 23.8, 1, 15.6, '#4d5d62'); k(22.2, 1, 14.7, 23.8, 1.16, 15.6, '#374449'); k(22.16, 2.04, 14.66, 23.84, 2.1, 15.64, '#272f33', 0.012); for (const x of [22.2, 23.76]) for (const z of [14.7, 15.56]) k(x, 1.16, z, x + 0.04, 2.04, z + 0.04, '#272f33'); for (const x of [22.26, 23.49]) k(x, 0.12, 15.6, x + 0.25, 0.54, 15.606, '#5d6e73', 0.002); });
    this.g(R, 'metal').box(22.57, 0.6, 14.75, 23.43, 1.0, 14.8, { color: '#0c1214', faces: 's' });
    b.occ.push({ x0: 22.2, z0: 14.7, x1: 23.8, z1: 15.6, y0: 0, y1: 1.1, tag: 'low' }, { x0: 18.65, z0: 15.65, x1: 19.35, z1: 16.35, y0: 0, y1: 0.93, tag: 'low' });
    at.quad([22.72, 1.02, 15.606], [0.12, 0, 0], [0, 0.12, 0], { uv: this.atlas.uv('echo'), emit: b.emitter([0.9, 0.9, 0.9]) }); at.quad([23.16, 1.02, 15.606], [0.12, 0, 0], [0, 0.12, 0], { uv: this.atlas.uv('echo'), emit: b.emitter([0.9, 0.9, 0.9]) });
    // preserved somethings behind the glass
    for (const [x, h, col, sd] of [[22.55, 0.64, '#24584f', 3], [23.45, 0.54, '#4a552f', 8]] as const) this.put(R, m4(x, 1.16, 15.05), g => { const q = g('paint'), m = g('metal'); q.rod([0, 0.01, 0], [0, h * 0.86, 0], 0.137, { color: col, n: 20 }); P.lathe(g('glass'), [[0.15, 0], [0.15, h]], 0, 0, 0, { color: '#cfe8e4', n: 20 }); m.rod([0, h, 0], [0, h + 0.05, 0], 0.158, { color: '#1f2526', n: 20 }); const d = dice(sd); for (let i = 0; i < 4; i++) { const a = d.r(-0.9, 0.9); tube(q, [[Math.sin(a) * 0.12, 0.1 + i * 0.05, Math.cos(a) * 0.125], [Math.sin(a + 0.3) * 0.13, h * 0.4, Math.cos(a + 0.3) * 0.137], [Math.sin(a - 0.2) * 0.13, h * 0.75, Math.cos(a - 0.2) * 0.134]], t => 0.016 * (1 - t) + 0.003, { color: '#b9b08e', n: 6, seg: 12 }); } });
    b.lights.push({ p: [23, 1.7, 16.2], c: ICE, i: 0.9, r: 4 }, { p: [19, 1.4, 16.8], c: ICE, i: 0.5, r: 3, on: x => !x.facts.has('hasEcho') }, { p: [14.7, 1.5, 19], c: [1, 0.45, 0.15], i: 0.9, r: 4, on: x => !x.facts.has('lockBroken'), rooms: [R] }, { p: [14.8, 2.5, 19], c: WARM, i: 1.7, r: 5.5, on: toGym, rooms: [R] });
    const vein = b.emitter(x => x.facts.has('hasPulse') ? [0.02, 0.03, 0.04] : sc(ICE, 0.8)); this.put(R, this.on(R, 'n', 23, 0.9, 0.0), g => P.growth(g, 17, 8, 1.75, vein, { r: 0.05, from: 0.5, floor: -0.88 })); this.put(R, m4(23, 0.004, 15.7, -Math.PI / 2), g => P.growth(g, 9, 5, 1.1, vein, { r: 0.024, from: 0.2, arc: [3.7, 5.7] }));
    // walls
    const hand = { emit: b.emitter([0.55, 0.8, 1]) }; this.decal(R, 'n', 'hand', 24.6, 1.6, 0.5, 0.55, hand); at.quad([23.3, 1.72, 15.61], [0.32, 0, 0], [0, 0.35, 0], { uv: this.atlas.uv('hand'), ...hand });
    this.decal(R, 's', 'bones', 17.2, 1.6, 0.95, 1.6); this.decal(R, 's', 'periodic', 21, 1.85, 2.9, 1.7, { frame: '#3a3a36' }); this.decal(R, 'n', 'pHang', 20.6, 1.7, 0.6, 0.84); this.decal(R, 'w', 'diagram', 21.15, 1.55, 1.15, 1.27, { off: 0.014, emit: b.emitter([0.85, 0.9, 0.9]), frame: '#2c3336' });
    for (let i = 0; i < 5; i++) this.wall(R, 's', 23.8 + i * 0.86, 1.42, g => { const m = g('metal'); rbox(m, -0.42, 0, 0, 0.42, 0.9, 0.17, { color: '#7d9092', r: 0.006, skip: 'n' }); for (const s of [-1, 1]) { rbox(m, s * 0.205 - 0.2, 0.02, 0.17, s * 0.205 + 0.2, 0.88, 0.185, { color: '#879a9b', r: 0.006, skip: 'n' }); rbox(m, s * 0.03 - 0.006, 0.12, 0.185, s * 0.03 + 0.006, 0.26, 0.205, { color: '#b9beba', r: 0.004 }); } });
    this.wall(R, 'n', 16, 1.45, g => { const w = g('wood'), d = dice(21); for (const y of [0, 0.42]) { rbox(w, -1.5, y, 0, 1.5, y + 0.03, 0.17, { color: '#6d5338', grain: 0, skip: 'n' }); for (const s of [-1.3, 0, 1.3]) rbox(g('metal'), s - 0.01, y - 0.11, 0, s + 0.01, y, 0.15, { color: '#5a6466' }); let x = -1.4; while (x < 1.36) { const r = d.r(0.035, 0.06), h = d.r(0.12, 0.26), q = d.f(); if (q < 0.6) { P.lathe(g('glass'), [[r, 0], [r, h * 0.8], [r * 0.6, h * 0.9], [r * 0.6, h]], x + r, y + 0.03, 0.085, { color: '#cfe4e0', n: 14 }); P.lathe(g('paint'), [[0, 0.002], [r * 0.93, 0.004], [r * 0.93, h * d.r(0.25, 0.7)], [0, h * 0.5]], x + r, y + 0.03, 0.085, { color: d.pick(['#4b7a63', '#8a6a34', '#3d5a7a', '#7a4258', '#6a6a4a', '#8a8474']), n: 12 }); g('metal').rod([x + r, y + 0.03 + h, 0.085], [x + r, y + 0.055 + h, 0.085], r * 0.68, { color: '#1c1c1c', n: 12 }); } else if (q < 0.85) { P.lathe(g('paint'), [[0, 0], [r, 0.004], [r, h * 0.75], [r * 0.55, h * 0.9], [r * 0.5, h], [0, h]], x + r, y + 0.03, 0.085, { color: d.pick(['#4a2e16', '#d1c9b2', '#4a2e16']), n: 14 }); } x += r * 2 + d.r(0.02, 0.08); } } });
    this.wall(R, 'n', 27.2, 0.75, g => P.extinguisher(g, this.art)); this.light(R, 'e', 'signSci', 16.2, 2.1, 1, 0.28, b.emitter(x => powered(x) ? [0.7, 0.75, 0.8] : [0.1, 0.12, 0.15]));
  }
  private gym() {
    const R = 'gym' as const, b = this.baker, p = this.g(R, 'paint'), m = this.g(R, 'metal'), at = this.g(R, 'atlas');
    const bank: [AnchorId, number][] = [['anchorA', 13], ['anchorB', 21], ['anchorC', 29]];
    for (const [id, x] of bank) for (const z of [28.5, 35]) {
      const on = (c: LightCtx) => !c.broken.has(id), e = b.emitter(c => on(c) ? [3, 2, 0.95] : [0.04, 0.035, 0.03]);
      this.put(R, m4(x, 5.45, z), g => P.highBay(g, e, GYM_H - 5.75)); b.lights.push({ p: [x, 5.25, z], c: AMBER, i: 8.5, r: 9.5, on });
    }
    // low work lights keep the floor, cover and routes legible whatever is broken
    const work = b.emitter([0.9, 1.2, 1.7]);
    for (const [x, z] of [[10.4, 27], [10.4, 38], [31.6, 27], [31.6, 33], [16, 39.6], [26, 39.6], [17.5, 24.4], [24.5, 24.4]]) { b.lights.push({ p: [x + (x < 11 ? 0.35 : x > 31 ? -0.35 : 0), 2.3, z + (z < 25 ? 0.35 : z > 39 ? -0.35 : 0)], c: [0.55, 0.68, 0.95], i: 1.15, r: 8 }); const side: Side = x < 11 ? 'w' : x > 31 ? 'e' : z < 25 ? 'n' : 's'; this.wall(R, side, side === 'w' || side === 'e' ? z : x, 2.31, g => { const q = g('metal'); rbox(q, -0.2, -0.1, 0, 0.2, 0.1, 0.06, { color: '#34373a', r: 0.012, skip: 'n' }); g('paint').geo(new THREE.CapsuleGeometry(0.055, 0.2, 4, 10).rotateZ(Math.PI / 2), m4(0, 0, 0.075), { emit: work }); for (const s of [-0.1, 0, 0.1]) tube(q, [[s, -0.08, 0.06], [s, -0.06, 0.13], [s, 0.06, 0.13], [s, 0.08, 0.06]], 0.005, { color: '#4a4d50', n: 5, seg: 8 }); }); }
    for (const id of ANCHORS) { const a = anchorPos[id], fx = -Math.sin(a.face), fz = -Math.cos(a.face); b.lights.push({ p: [a.x + fx * 0.5, 1.6, a.z + fz * 0.5], c: ICE, i: 2.1, r: 6.5, on: c => !c.broken.has(id) && !c.facts.has('defeated') }); }
    // the way out
    const ex = b.emitter(c => c.facts.has('defeated') ? [0.45, 3, 1] : [0.5, 0.09, 0.05]); this.light(R, 's', 'exit', 21, 2.98, 1.7, 0.69, ex); b.lights.push({ p: [21, 2.7, 39.2], c: GREEN, i: 2.1, r: 12, on: has('defeated') }, { p: [21, 2.8, 39.4], c: RED, i: 0.5, r: 4, on: c => !c.facts.has('defeated') });
    // court lines, drawing the eye to the south door; worn through where people ran
    const wear = (n0: number) => { for (let i = n0; i < count(p); i++) { const x = p.pos[i * 3], z = p.pos[i * 3 + 2], k = 0.62 + 0.38 * Math.abs(Math.sin(x * 2.3 + z * 1.7) * Math.sin(z * 3.1 - x)); for (let c = 0; c < 3; c++) p.col[i * 3 + c] = p.col[i * 3 + c] * k + 0.45 * (1 - k) * [0.62, 0.4, 0.22][c]; } }, n0 = count(p);
    const line = (x0: number, z0: number, x1: number, z1: number, c = '#b0752a') => p.quad([x0, 0.005, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], { color: c, seg: 0.5 }), t = 0.06;
    for (const [a, c, d, e] of [[12, 26, 30, 26 + t], [12, 38.4, 30, 38.4 + t], [12, 26, 12 + t, 38.4 + t], [30 - t, 26, 30, 38.4 + t], [12, 32.2, 30, 32.2 + t]]) line(a, c, d, e);
    const arc = (cx: number, cz: number, r: number, a0: number, a1: number, c = '#b0752a') => { const n = Math.round((a1 - a0) * r / 0.22), k = count(p); for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; for (const q of [r + t, r]) { p.pos.push(cx + Math.cos(a) * q, 0.005, cz + Math.sin(a) * q); p.nor.push(0, 1, 0); p.uv.push(a * r, q); const w = new THREE.Color(c); p.col.push(w.r, w.g, w.b); p.emit.push(-1); } if (i < n) { const v = k + i * 2; p.idx.push(v, v + 1, v + 3, v, v + 3, v + 2); } } };
    arc(21, 32.2, 1.8, 0, 6.2832); arc(21, 26, 1.8, 0, Math.PI); arc(21, 38.46, 1.8, Math.PI, Math.PI * 2); arc(12, 32.23, 5.2, -1.3, 1.3, '#8c4a34'); arc(30, 32.23, 5.2, Math.PI - 1.3, Math.PI + 1.3, '#8c4a34');
    for (const x of [19.6, 22.3]) line(x, 38.4, x + 0.1, 40, '#c9a33c'); for (let i = 0; i < 6; i++) for (const x of [16.6, 23.6]) line(x, 27 + i * 2, x + 0.34, 27.7 + i * 2, '#8a4426'); wear(n0);
    // folded bleachers, mats
    for (const c of cover.filter(q => q.tag.includes('gym') && q.y1 > 2.2)) { const n = Math.round((c.z1 - c.z0) / 1.75), L = (c.z1 - c.z0) / n; for (let i = 0; i < n; i++) this.put(R, m4(c.x0, 0, c.z0 + i * L), g => P.bleacher(g, L, c.y1, c.x1 - c.x0)); }
    const mat = cover.find(q => q.tag.includes('gym') && q.y1 < 2.2)!; for (let i = 0; i < 4; i++) this.put(R, m4(mat.x0 + i, 0, mat.z0), g => { const q = g('paint'), D = mat.z1 - mat.z0; rbox(q, 0.008, 0.02, 0, 0.992, mat.y1, D, { color: i % 2 ? '#38526f' : '#8f7434', r: 0.035 }); for (const y of [0.5, 1.55]) rbox(q, 0, y, -0.008, 1, y + 0.055, D + 0.008, { color: '#17171a', r: 0.004 }); for (const y of [0.527, 1.577]) for (const z of [-0.012, D + 0.008]) rbox(g('metal'), 0.44, y - 0.04, z, 0.56, y + 0.04, z + 0.006, { color: '#a5a69f', r: 0.002 }); });
    // high dressing
    for (const x of [13, 17, 21, 25, 29]) for (let i = 0; i < 6; i++) this.put(R, new THREE.Matrix4(), g => P.truss(g('metal'), x, 24.1 + i * 2.63, 26.73 + i * 2.63, 5.98, '#4c3c33')); for (const z of [26, 29, 32, 35, 38]) this.pipe(R, [[10.1, 6.46, z], [31.9, 6.46, z]], 0.03, '#4c3c33'); this.pipe(R, [[10.2, 5.2, 24.1], [10.2, 5.2, 39.9]], 0.07, '#6f6a5e');
    for (const [s, z] of [['w', 32.2], ['e', 31.4]] as const) this.wall(R, s, z, 3.02, g => P.hoop(g));
    for (const [side, x] of [['n', 16], ['n', 26]] as const) this.wall(R, side, x, 5.5, g => P.clothBanner(g, this.art, 'banner', 4.6, 1.8, x)); this.decal(R, 'e', 'pDance', 28.6, 1.8, 0.8, 1.12);
    for (const [s, a0, n] of [['w', 25.2, 6], ['w', 33.9, 5], ['e', 25.4, 3], ['e', 29.6, 5], ['e', 37.4, 2], ['n', 14.1, 5], ['n', 22.6, 5], ['s', 11, 7], ['s', 24.2, 7]] as const) for (let i = 0; i < n; i++) this.wall(R, s, a0 + i * 0.92 + 0.46, 0, g => P.wallPad(g, 0.92, 1.75, i % 2 ? '#5a2724' : '#64302a'));
    this.put(R, m4(17.3, 0, 35.6), g => P.ballProp(g, 0.12, '#8a4a26')); this.put(R, m4(23.1, 0, 37.6), g => P.ballProp(g, 0.12, '#7d4224')); this.wall(R, 's', 21, 4.55, g => rbox(g('metal'), -2.4, -0.9, 0, 2.4, 0.9, 0.12, { color: '#1c1815', r: 0.02, skip: 'n' }));
    // the wrong thing: a fourth place laid out in tape on the floor, already ticked
    this.decalFlat(R, 'hand', 21, 28.6, 0.9, 1, { emit: b.emitter([0.3, 0.55, 0.8]) });
    // anchors: cage, plinth, cable up to the scoreboard, and what has grown out of them
    for (const id of ANCHORS) {
      const a = anchorPos[id], fx = -Math.sin(a.face), fz = -Math.cos(a.face), rx = Math.cos(a.face), rz = -Math.sin(a.face), at3 = (s: number, y: number, d: number): RGB => [a.x + rx * s + fx * d, y, a.z + rz * s + fz * d], side: Side = id === 'anchorA' ? 'w' : id === 'anchorB' ? 'n' : 'e', dead = (c: LightCtx) => c.broken.has(id) || c.facts.has('defeated');
      const base = furniture.find(q => q.tag === id + ':base')!, ce = b.emitter(c => dead(c) ? [0.012, 0.014, 0.016] : sc(ICE, 0.95)), cable = b.emitter(c => dead(c) ? [0.03, 0.035, 0.04] : sc(ICE, 0.9));
      this.put(R, new THREE.Matrix4(), g => { const q = g('metal'); rbox(q, base.x0, 0, base.z0, base.x1, 0.6, base.z1, { color: '#2a2e35', r: 0.02 }); rbox(q, base.x0 - 0.012, 0.5, base.z0 - 0.012, base.x1 + 0.012, 0.545, base.z1 + 0.012, { color: '#a5852c', r: 0.006 });
        for (const s of [-1, 1]) { tube(q, [at3(s * 0.45, 0.6, -0.5), at3(s * 0.66, 1.1, -0.36), at3(s * 0.62, 1.6, -0.26), at3(s * 0.45, 2.05, -0.22), at3(s * 0.2, 2.4, -0.2)], k => 0.055 * (1 - k * 0.75), { color: '#262a33', n: 9, seg: 18 }); tube(q, [at3(s * 0.3, 0.58, -0.4), at3(s * 0.5, 0.95, -0.3), at3(s * 0.7, 1.3, -0.24)], k => 0.035 * (1 - k * 0.8), { color: '#1c1a22', n: 7, seg: 10 }); }
        for (let i = 0; i < 12; i++) { const k = i / 12 * 6.283 + 0.26, c = Math.cos(k), s = Math.sin(k); tube(q, [at3(c * 0.64, 1.5 + s * 0.64, 0), at3(c * 0.62, 1.5 + s * 0.62, -0.24), at3(c * 0.5, 1.5 + s * 0.5, -0.42)], 0.013, { color: '#4b535e', n: 6, seg: 6 }); }
        q.geo(new THREE.TorusGeometry(0.5, 0.022, 8, 36), m4(...at3(0, 1.5, -0.42), 0, a.face), { color: '#4b535e' }); q.geo(new THREE.CircleGeometry(0.5, 32), m4(...at3(0, 1.5, -0.44), 0, a.face + Math.PI), { color: '#12161c' }); q.geo(new THREE.TorusGeometry(0.7, 0.05, 10, 48), m4(...at3(0, 1.5, -0.03), 0, a.face), { color: '#242a34' }); for (let i = 0; i < 8; i++) { const k = i / 8 * 6.283; q.rod(at3(Math.cos(k) * 0.7, 1.5 + Math.sin(k) * 0.7, 0.01), at3(Math.cos(k) * 0.7, 1.5 + Math.sin(k) * 0.7, 0.035), 0.022, { color: '#6d7681', n: 6 }); } });
      this.wall(R, side, side === 'n' ? a.x : a.z, 1.5, g => { P.growth(g, 40 + a.x, this.q === 'low' ? 6 : 11, 2.5, ce, { r: 0.075, from: 0.5, floor: -1.49 }); }); this.put(R, m4(a.x - fx * 0.3, 0.004, a.z - fz * 0.3, -Math.PI / 2), g => { const k = Math.atan2(-fz, fx); P.growth(g, 60 + a.x, this.q === 'low' ? 4 : 7, 2.3, ce, { r: 0.034, from: 0.24, arc: [k - 1.35, k + 1.35] }); });
      const fc: RGB = [fx > 0.5 ? base.x1 + 0.004 : fx < -0.5 ? base.x0 - 0.004 : a.x, 0.1, fz > 0.5 ? base.z1 + 0.004 : a.z];
      at.quad([fc[0] - (Math.abs(fx) > 0.5 ? 0 : 0.19), 0.09, fc[2] + (fx > 0.5 ? 0.19 : fx < -0.5 ? -0.19 : 0)], fx > 0.5 ? [0, 0, -0.38] : fx < -0.5 ? [0, 0, 0.38] : [0.38, 0, 0], [0, 0.38, 0], { uv: this.atlas.uv('echo'), emit: b.emitter(c => c.broken.has(id) ? [0.05, 0.05, 0.05] : [0.95, 0.95, 0.95]) });
      const pts: RGB[] = id === 'anchorA' ? [[10.15, 1.5, 32], [10.15, 5.7, 32], [10.15, 5.7, 39.8], [18.6, 5.2, 39.85]] : id === 'anchorC' ? [[31.85, 1.5, 36], [31.85, 5.7, 36], [31.85, 5.7, 39.8], [23.4, 5.2, 39.85]] : [[21, 1.5, 24.15], [21, 5.85, 24.15], [21, 5.85, 39.8], [21, 5.4, 39.85]];
      this.pipe(R, pts, 0.04, '#15181c'); for (let i = 0; i < 3; i++) { const o = (q: RGB): RGB => [q[0] + (id === 'anchorC' ? -0.05 : 0.05), q[1] - 0.03, q[2] + (id === 'anchorB' && i === 0 ? 0.05 : 0)]; m.rod(o(pts[i]), o(pts[i + 1]), 0.012, { emit: cable, n: 5 }); }
    }
  }
  private exit() {
    const R = 'exit' as const, b = this.baker, p = this.g(R, 'paint');
    this.windowFrame(this.wins.find(w => w.room === R)!); this.fixture(R, 21, 42, { alongX: true, c: [0.8, 1, 0.85], i: 1.7, r: 6 }); b.lights.push({ p: [21, 1.8, 43.6], c: [0.6, 0.75, 1], i: 0.8, r: 5 });
    p.box(19.5, 0.003, 41.2, 22.5, 0.014, 43.2, { color: '#2e2520', seg: 0.4 }); for (let i = 0; i < 15; i++) p.box(19.56 + i * 0.2, 0.014, 41.26, 19.62 + i * 0.2, 0.019, 43.14, { color: '#3b312a', seg: 1, faces: 'tew' });
    this.wall(R, 'w', 42, 1.95, g => { rbox(g('wood'), -1.4, 0, 0, 1.4, 0.12, 0.03, { color: '#6b4528', grain: 0, skip: 'n' }); for (let i = 0; i < 7; i++) tube(g('metal'), [[-1.2 + i * 0.4, 0.07, 0.03], [-1.2 + i * 0.4, 0.05, 0.09], [-1.2 + i * 0.4, 0.09, 0.115]], 0.007, { color: '#a08a4e', n: 6, seg: 8 }); rbox(g('wood'), -1.35, -1.5, 0, 1.35, -1.46, 0.2, { color: '#6b4528', grain: 0, skip: 'n' }); for (const [x, c] of [[-0.9, '#5a2a24'], [0.75, '#2c3a30']] as const) for (const s of [0, 0.13]) { rbox(g('paint'), x + s, -1.46, 0.03, x + s + 0.1, -1.4, 0.19, { color: c, r: 0.02 }); rbox(g('paint'), x + s, -1.42, 0.03, x + s + 0.1, -1.24, 0.11, { color: c, r: 0.025 }); } });
    for (const [z, c, sd, L] of [[41.0, '#8f7236', 3, 0.85], [42.0, '#474e58', 5, 1.12], [42.8, '#4a5a72', 9, 0.9]] as const) this.wall(R, 'w', z, 2.0, g => P.coat(g, c, sd, L)); this.decal(R, 'e', 'pMissing', 42, 1.7, 0.7, 0.98); this.decal(R, 'e', 'plan', 43, 1.6, 0.5, 0.375, { frame: '#5b1f1a' });
    this.light(R, 's', 'exit', 21, 2.86, 1.1, 0.45, b.emitter([0.35, 2.4, 0.8]));
  }
  private paPanels() {
    const list = PANELS;
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.62, 0.17), this.pa, list.length), yaw = { n: 0, s: Math.PI, w: Math.PI / 2, e: -Math.PI / 2 }; m.frustumCulled = false; m.name = 'pa';
    list.forEach(([room, s, a, y], i) => { const r = rooms[room], d = 0.176, k = room === 'gym' ? 1.8 : 1; m.setMatrixAt(i, m4(s === 'w' ? r.x0 + d : s === 'e' ? r.x1 - d : a, y - 0.09 * k, s === 'n' ? r.z0 + d : s === 's' ? r.z1 - d : a, 0, yaw[s], 0, k)); });
    this.group.add(m);
  }

  private shadows() { this.group.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const mat = m.material as THREE.Material; if (mat.transparent || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) return; m.castShadow = !/:(floor|ceil|atlas)$/.test(m.name); m.receiveShadow = true; }); }

  // ------------------------------------------------------------------ lighting
  private rebake(parts: Part[]) { const t = performance.now(); this.baker.bake(parts, this.ctx); this.stats.bakeMs = performance.now() - t; }
  private relight(state: State) {
    const next: LightCtx = { facts: new Set(state.facts), broken: new Set(state.broken) }, prev = this.ctx;
    const f = [...next.facts].sort().join(), g = [...prev.facts].sort().join(), h = [...next.broken].sort().join(), j = [...prev.broken].sort().join(); if (f === g && h === j) return;
    const rs = this.baker.changed(prev, next); this.ctx = next;
    // lit signs, veins and lenses change too, and glow where no lamp does
    this.baker.emitters.forEach((e, i) => { const a = e(prev), b = e(next); if (a[0] !== b[0] || a[1] !== b[1] || a[2] !== b[2]) for (const q of this.lamps[i]) rs.add(q); });
    if (rs.size) this.rebake(this.baked.filter(p => rs.has(p.room)));
  }
  probe(p: Vec3, out: THREE.Color): THREE.Color {
    const id = roomAt(p) ?? (p.x < 10 ? 'west' : 'exit'), r = rooms[id];
    this.baker.probe(id, Math.min(r.x1 - 0.1, Math.max(r.x0 + 0.1, p.x)), p.y, Math.min(r.z1 - 0.1, Math.max(r.z0 + 0.1, p.z)), this.ctx, out);
    return out.multiply(this.roomLight[id]);
  }

  // ------------------------------------------------------------------ per frame
  onEvent(e: GameEvent, _s: State) {
    switch (e.type) {
      case 'introStep':
        if (e.step === 'kitHere') this.checks = 1; if (e.step === 'juneHere') this.checks = 2; if (e.step === 'samHere') this.checks = 3; if (e.step === 'fourthRow') { this.typing = true; this.typed = 0; } if (e.step === 'imitation') { this.typing = true; this.typed = 3; this.four = true; } if (e.step === 'door') this.passageOpen = true; break;
      case 'chairFall': this.chairT = 0; break;
      case 'friendsSealed': this.passageOpen = false; break;
      case 'locker': this.cabs[e.id].t = 0; break;
      case 'lockerHandle': this.cabs[e.id].rattle = T.teacher.inspectSeconds; break;
      case 'lockerEmpty': this.cabs[e.id].t = 0; break;
      case 'bookFixed': this.bookT = 0; break;
      case 'noteOut': this.noteT = 0; this.noteAt.set(e.at.x, 0, e.at.z); this.noteDir = e.at.z < 5 ? 1 : -1; break;
      case 'recorder': this.reelSpin = 1; this.surge = 1.3; break;
      case 'echo': if (e.hit === 'receiver') this.receiverPulse = 1; break;
      case 'anchorBreak': this.afx[e.id].broken = 0; this.surge = 0.9; break;
      default:
    }
  }
  sync(s: State) {
    const f = s.facts; this.relight(s); this.baker.advance(Infinity); this.cubes.refresh(); this.sky.dusk.value = this.dusk(s);
    for (const l of this.leaves) { l.k = isOpen(l.open!, f) ? 1 : 0; l.obj.rotation.y = l.swing * l.k; }
    this.passageOpen = false; this.passage.k = 0; this.passage.obj.rotation.y = 0;
    const seen = f.has('revealed'); this.checks = seen ? 3 : 0; this.typing = this.four = seen; this.typed = seen ? 3 : 0;
    this.chairT = seen ? 9 : -1; this.bookT = f.has('lessonDone') ? 9 : -1; this.noteT = f.has('lessonDone') && this.noteT >= 0 ? 9 : -1; this.reelSpin = f.has('powered') ? 1 : 0; this.drawerK = f.has('caseOpen') ? 1 : 0; this.receiverPulse = 0; this.surge = 0;
    for (const id of LOCKERS) { this.cabs[id].t = 9; this.cabs[id].rattle = 0; }
    for (const id of ANCHORS) this.afx[id] = { open: s.anchors[id].open > 0 ? 1 : 0, broken: s.broken.has(id) ? 9 : -1, core: 0 };
    this.update(s, 0, 0, new THREE.Vector3(-99, 0, -99)); // off the map: everything visible until the next frame
  }
  update(s: State, time: number, dt: number, cam: THREE.Vector3) {
    const f = s.facts; this.relight(s); this.cubes.refresh();
    this.sky.t.value = this.beam.uniforms.t.value = time; this.sky.dusk.value = damp(this.sky.dusk.value, this.dusk(s), 0.12, dt); const bolt = this.lightning(time, dt);
    // light moods: one tired tube per hall, a surge when power moves
    this.surge = Math.max(0, this.surge - dt); this.flick = Math.sin(time * 1.7) + Math.sin(time * 4.3 + 1) > 1.72 ? 0.62 + 0.38 * Math.abs(Math.sin(time * 41)) : 1;
    const jolt = this.surge > 0 ? 0.35 + 0.65 * Math.abs(Math.sin(time * 23) * Math.sin(time * 7.7)) : 1;
    for (const r of roomList) { const k = (r.id === 'west' || r.id === 'cross' || r.id === 'east' ? this.flick : 1) * (r.id === 'class104' ? 1 : jolt); this.roomLight[r.id].setScalar(k); if (bolt > 0 && (r.id === 'class104' || r.id === 'av' || r.id === 'east' || r.id === 'exit')) { const c = this.roomLight[r.id]; c.r += bolt * 0.35; c.g += bolt * 0.42; c.b += bolt * 0.6; } }
    if (s.assist && !f.has('lessonDone')) { this.roomLight.library.setScalar(1.5); this.roomLight.west.multiplyScalar(1.3); }
    // doors
    for (const l of this.leaves) { l.k = damp(l.k, isOpen(l.open!, f) ? 1 : 0, l.open!.flag === 'revealed' ? 7 : 3.5, dt); l.obj.rotation.y = l.swing * l.k; }
    this.passage.k = damp(this.passage.k, this.passageOpen ? 1 : 0, 8, dt); this.passage.obj.rotation.y = -this.passage.swing * this.passage.k;
    for (const id of LOCKERS) {
      const c = this.cabs[id]; c.t += dt; c.rattle = Math.max(0, c.rattle - dt); const t = c.t, o = t < 0.22 ? ease(t / 0.22) : t < 0.5 ? 1 : t < 0.95 ? 1 - ease((t - 0.5) / 0.45) : 0;
      c.part.mesh.rotation.y = c.swing * o + (c.rattle > 0 ? Math.sin(time * 47) * 0.012 : 0); const sh = c.rattle > 0 ? Math.sin(time * 31) * 0.4 * Math.abs(Math.sin(time * 5)) : 0; c.handle.mesh.rotation.set(0, 0, 0); if (lockers[id].room === 'library') c.handle.mesh.rotation.z = sh; else c.handle.mesh.rotation.x = sh;
    }
    // room 104: the clock runs backwards until someone notices, then stops
    if (!f.has('revealed')) this.second.mesh.rotation.z = Math.floor(time * 1) * Math.PI / 30 + ease(Math.min(1, (time % 1) * 6)) * Math.PI / 30;
    if (this.typing) this.typed = Math.min(3, this.typed + dt * 2.2);
    this.sheet.draw(`${this.checks}|${'Sam'.slice(0, Math.floor(this.typed + (this.typing ? 0.4 : 0)))}|${this.four ? 1 : 0}`); this.sheetMat.color.setScalar(0.92 + 0.05 * Math.sin(time * 13) * Math.sin(time * 3.1)); this.beam.uniforms.k.value = this.sheetMat.color.r;
    if (this.chairT >= 0) { this.chairT += dt; const k = Math.min(1, this.chairT / 0.38), a = k * k * 1.5, c = this.chair.mesh; c.rotation.x = a + (this.chairT > 0.38 && this.chairT < 0.7 ? Math.sin((this.chairT - 0.38) * 20) * 0.06 : 0); c.position.z = FRIEND_SEATS.kit.z + 0.2 + k * 0.15; } else { this.chair.mesh.rotation.x = 0; this.chair.mesh.position.z = FRIEND_SEATS.kit.z + 0.2; }
    if (this.bookT >= 0) this.bookT += dt; const bk = this.bookT < 0 ? 0 : ease(Math.min(1, this.bookT / 0.7)); for (const b of this.books) b.part.mesh.rotation.y = b.yaw * (1 - bk);
    if (this.noteT >= 0) { this.noteT += dt; const k = ease(Math.min(1, this.noteT / 0.5)), m = this.note.mesh; m.visible = true; m.position.set(this.noteAt.x, 0.02, this.noteAt.z - (1 - k) * 0.4 * this.noteDir); m.rotation.y = 0.25 + (this.noteDir < 0 ? 0 : Math.PI); } else this.note.mesh.visible = false;
    if (this.reelSpin) for (const r of this.reels) { r.mesh.rotation.set(0, 0, 0); r.mesh.rotateX(0.67); r.mesh.rotateY(time * 2.4); r.mesh.rotateX(-0.67); }
    this.drawerK = damp(this.drawerK, f.has('caseOpen') ? 1 : 0, 5, dt); this.drawer.mesh.position.z = 15.6 + this.drawerK * 0.36; this.driverModel.mesh.position.z = 15.6 + this.drawerK * 0.36; this.driverModel.mesh.position.y = T3.driver.y + this.drawerK * 0.3; this.driverModel.mesh.visible = !f.has('hasPulse') && this.drawerK > 0.02;
    this.casterModel.mesh.visible = !f.has('hasEcho'); this.lockPart.mesh.visible = !f.has('lockBroken');
    // roll call on every PA panel
    const sp = s.scan.phase; this.pa.uniforms.mode.value = sp === 'warning' ? 1 : sp === 'listen' ? 2 : 0; this.pa.uniforms.k.value = sp === 'warning' ? Math.min(1, s.scan.t / 0.5) : 1 - s.scan.t / T.scan.listen;
    // rings and shells
    this.receiverPulse = Math.max(0, this.receiverPulse - dt * 0.7); this.board.draw(f.has('defeated') ? 'done' : String(s.broken.size));
    const beat = 0.75 + 0.25 * Math.sin(time * 3), listening = sp === 'listen';
    for (const r of this.rings) {
      let k = beat; const c = r.mat.color; c.setRGB(0.04, 0.42, 0.95);
      if (r.id === 'receiver') { k = beat + this.receiverPulse * 3; if (f.has('caseOpen')) c.setRGB(0.06, 0.6, 0.4); }
      else if (r.id === 'lock') { r.mesh.visible = !f.has('lockBroken'); c.setRGB(1, 0.26, 0.04); }
      else { const dead = s.broken.has(r.id) || f.has('defeated'); if (dead) { c.setRGB(0.04, 0.05, 0.06); k = 1; } else if (s.anchors[r.id].open > 0) c.setRGB(1, 0.42, 0.06); else if (listening) k = 1.6; }
      c.multiplyScalar(k); const h = this.halos.find(q => q.id === r.id)!; h.s.visible = r.mesh.visible && c.b + c.r > 0.3; (h.s.material as THREE.SpriteMaterial).color.copy(c).multiplyScalar(0.38);
    }
    const M = new THREE.Matrix4(), base = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), col = new THREE.Color();
    ANCHORS.forEach((id, i) => {
      const a = anchorPos[id], x = this.afx[id], op = s.anchors[id].open, broken = s.broken.has(id) || f.has('defeated'); x.open = damp(x.open, op > 0 || broken ? 1 : 0, 9, dt); if (x.broken >= 0) x.broken += dt; else if (broken) x.broken = 9;
      base.compose(new THREE.Vector3(a.x, a.y, a.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, a.face, 0)), new THREE.Vector3(1, 1, 1)); // -z is outward
      for (let j = 0; j < 6; j++) {
        const an = j / 6 * Math.PI * 2, t = x.broken;
        if (t > 1.4) { M.copy(zero); } else {
          const fly = t >= 0 ? t : 0; // closed: petals fold over the core; open: laid back around the ring
          M.copy(base).multiply(new THREE.Matrix4().makeRotationZ(an)).multiply(m4(0, 0.1 + 0.32 * x.open + fly * 2.2, 0.12 - 0.1 * x.open - fly * 1.6, -Math.PI / 2 - 0.45 + x.open * 1.5 + fly * 6, 0, 0)); if (fly) M.premultiply(new THREE.Matrix4().makeTranslation(0, -3.2 * fly * fly, 0));
        }
        this.petals.setMatrixAt(i * 6 + j, M);
      }
      for (let j = 0; j < 8; j++) { const an = Math.PI / 2 - (j + 0.5) / 8 * Math.PI * 2, on = op > j; if (broken || op <= 0) M.copy(zero); else M.copy(base).multiply(m4(-Math.cos(an) * 0.78, Math.sin(an) * 0.78, -0.03, 0, 0, -(an - Math.PI / 2))); this.ticks.setMatrixAt(i * 8 + j, M); this.ticks.setColorAt(i * 8 + j, col.setRGB(...(on ? op < 3 ? [1, 0.1, 0.03] : [1, 0.62, 0.12] : [0.05, 0.05, 0.05]) as RGB)); }
      const burst = x.broken >= 0 && x.broken < 0.35 ? 1 + x.broken * 9 : 0, ks = burst || (broken ? 0 : 0.3 + 0.8 * x.open * (1 + 0.2 * Math.sin(time * 11)));
      M.copy(base).multiply(m4(0, 0, -0.06, time, time * 1.3, 0, ks)); this.cores.setMatrixAt(i, M); this.cores.setColorAt(i, burst ? col.setRGB(3, 3, 3) : x.open < 0.3 ? col.setRGB(0.02, 0.1, 0.2) : col.setRGB(1, 0.24 + 0.14 * Math.sin(time * 11), 0.03));
    });
    this.petals.instanceMatrix.needsUpdate = this.ticks.instanceMatrix.needsUpdate = this.cores.instanceMatrix.needsUpdate = true; this.ticks.instanceColor!.needsUpdate = this.cores.instanceColor!.needsUpdate = true;
    this.cull(s, cam);
  }
  /** How far the evening has gone: gold until Room 104 lets go, night by the time the gym opens. */
  private dusk(s: State) { const f = s.facts; return f.has('defeated') ? 1 : f.has('lockBroken') ? 0.92 : f.has('powered') ? 0.72 : f.has('lessonDone') ? 0.42 : f.has('revealed') ? 0.2 : 0; }
  /** Far-off storm: two quick pulses now and then, or one slow faint swell when flashes are reduced. */
  private lightning(time: number, dt: number) {
    this.strike += dt; if (this.strike > this.nextStrike) { this.strike = 0; this.nextStrike = 16 + 22 * Math.abs(Math.sin(time * 12.9898)); } const t = this.strike;
    const k = this.reducedFlash ? t < 2.4 ? 0.1 * Math.sin(t / 2.4 * Math.PI) ** 2 : 0 : t < 1.1 ? Math.exp(-t * 16) * 0.5 + (t > 0.14 ? Math.exp(-(t - 0.14) * 6.5) * 0.9 : 0) : 0;
    this.sky.flash.value = k * (0.35 + 0.65 * this.sky.dusk.value); return k < 0.01 ? 0 : this.sky.flash.value;
  }
  /** Walk outwards from the camera's room through open doorways, narrowing the view at each one. */
  private cull(s: State, cam: THREE.Vector3) {
    const start = roomAt(cam), seen = new Set<RoomId>(start ? [start] : roomList.map(r => r.id));
    const visit = (room: RoomId, lo: number, hi: number, path: RoomId[]) => {
      for (const o of openings) {
        const next = o.a === room ? o.b : o.b === room ? o.a : null; if (!next || path.includes(next) || !isOpen(o, s.facts)) continue;
        const h = o.w / 2 + 0.1, X = o.axis === 'x', px = o.x - cam.x, pz = o.z - cam.z;
        if (Math.abs(X ? px : pz) < 0.4 && Math.abs(X ? pz : px) < h + 0.4) { seen.add(next); visit(next, -Math.PI, Math.PI, [...path, next]); continue; }
        let a = Math.atan2(pz - (X ? h : 0), px - (X ? 0 : h)), b = Math.atan2(pz + (X ? h : 0), px + (X ? 0 : h));
        while (b - a > Math.PI) b -= 2 * Math.PI; while (a - b > Math.PI) b += 2 * Math.PI; if (a > b) [a, b] = [b, a];
        for (const k of [-2 * Math.PI, 0, 2 * Math.PI]) { const l = Math.max(lo, a + k), u = Math.min(hi, b + k); if (u > l) { seen.add(next); visit(next, l, u, [...path, next]); } }
      }
    };
    if (start) visit(start, -Math.PI, Math.PI, [start]);
    for (const p of this.parts) if (!p.name) p.mesh.visible = seen.has(p.room); else if (p.mesh.visible && !seen.has(p.room)) p.mesh.visible = false; else if (/^(second|kitChair|book|reel|drawer|locker|service)/.test(p.name)) p.mesh.visible = seen.has(p.room);
    const out = seen.has('class104') || seen.has('av') || seen.has('east') || seen.has('exit'); for (const m of this.yards) m.visible = out;
    for (const l of this.leaves) l.obj.visible = seen.has(l.open!.a) || seen.has(l.open!.b);
    const gym = seen.has('gym'); this.petals.visible = this.ticks.visible = this.cores.visible = gym && !s.facts.has('defeated') || gym && ANCHORS.some(a => this.afx[a].broken < 1.5);
    for (const g of [this.rings.map(r => [r.id, r.mesh] as const), this.halos.map(h => [h.id, h.s] as const)]) for (const [id, o] of g) if (!seen.has(id === 'receiver' || id === 'lock' ? 'science' : 'gym')) o.visible = false; else if (id !== 'lock' && g[0][1] instanceof THREE.Mesh) o.visible = true;
  }
  dispose() {
    this.group.traverse(o => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); const k = (m as { material?: THREE.Material | THREE.Material[] }).material; if (k) for (const q of Array.isArray(k) ? k : [k]) q.dispose(); });
    for (const t of Object.values(this.tex)) if (typeof t === 'object') { t.map.dispose(); t.normalMap.dispose(); t.roughnessMap.dispose(); } for (const t of [this.boardTex, this.sky.pic.value, this.atlas.tex, this.sheet.tex, this.board.tex, this.glow]) t.dispose(); for (const e of this.extra) e.dispose(); this.group.removeFromParent();
  }
}
/** Vertex colour is the paint; the mask says where the paint is gone. */
function tinted(kind: Kind, m: THREE.MeshStandardMaterial) {
  const wide = { wall: 'vec2(.213, 1.)', floor: 'mat2(.23, .07, -.07, .23)', ceil: 'mat2(.27, .09, -.09, .27)' }[kind as string], dirt = kind === 'ceil' ? 'vec3(.62, .47, .27)' : kind === 'wall' ? 'vec3(.6, .49, .35)' : 'vec3(.62, .55, .45)';
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vec3(1.), vColor.rgb, texture2D(roughnessMap, vRoughnessMapUv).r);' + (wide ? ` diffuseColor.rgb *= mix(vec3(1.), ${dirt}, texture2D(roughnessMap, ${wide} * vRoughnessMapUv).b);` : '')); };
  m.customProgramCacheKey = () => key.call(m) + '|mask' + (wide ? kind : ''); return m;
}
/** Laboratory glass: nearly clear face on, bright and dense at the edges, reflections undimmed. */
function clearGlass() {
  const m = bakedMaterial({ vertexColors: true, roughness: 0.06, metalness: 0, transparent: true, depthWrite: false, opacity: 0.1 }), before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `{ float e = pow(1. - abs(dot(normal, geometryViewDir)), 2.4), a = clamp(.07 + .5 * e, 0., 1.); gl_FragColor = vec4(totalDiffuse * a * .7 + min(totalSpecular, vec3(.9)) * (.35 + e), clamp(a + dot(totalSpecular, vec3(.12)), 0., 1.)); }`); };
  m.customProgramCacheKey = () => key.call(m) + '|glass'; return m;
}
export type { Box };
