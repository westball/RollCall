import * as THREE from 'three';
import '@fontsource/graduate/400.css'; import '@fontsource/courier-prime/400.css'; import '@fontsource/gochi-hand/400.css';
import { SchoolView } from '../src/view/school.ts';
import { ANCHORS, type State } from '../src/game/types.ts';
import { lockers } from '../src/world/level.ts';
await Promise.all(['40px Graduate', '20px "Courier Prime"', '20px "Gochi Hand"'].map(f => document.fonts.load(f)));
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(1280, 720); document.body.append(r.domElement);
r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
const scene = new THREE.Scene(); scene.background = new THREE.Color('#05070a'); scene.fog = new THREE.FogExp2('#0a0d10', 0.018);
const cam = new THREE.PerspectiveCamera(72, 16 / 9, 0.03, 70); cam.rotation.order = 'YXZ';
const spot = new THREE.SpotLight('#fff1d6', 0, 16, 0.42, 0.6, 1.4); scene.add(spot, spot.target);
const school = new SchoolView({ lowTextures: false }); scene.add(school.group);
const state = (facts: string[] = [], broken: string[] = [], o: any = {}) => ({ facts: new Set(facts), broken: new Set(broken), scan: { phase: 'off', t: 0 }, anchors: Object.fromEntries(ANCHORS.map(a => [a, { open: 0 }])), assist: false, ...o }) as unknown as State;
const v = new THREE.Vector3();
Object.assign(window, { rc: {
  school, state, stats: school.stats, lockers,
  shot(facts: string[], broken: string[], x: number, y: number, z: number, yaw: number, pitch: number, o: any = {}) {
    const s = state(facts, broken, o.state); school.sync(s); for (const e of o.events ?? []) school.onEvent(e, s); for (let i = 0; i < (o.steps ?? 30); i++) school.update(s, 10 + i / 30, 1 / 30, v);
    cam.position.set(x, y, z); school.update(s, 11, 1 / 30, cam.position); cam.rotation.set(pitch, yaw, 0); spot.intensity = o.light ? 60 : 0; spot.position.copy(cam.position); spot.target.position.copy(cam.position).add(cam.getWorldDirection(new THREE.Vector3())); spot.target.updateMatrixWorld();
    r.render(scene, cam); return { ...r.info.render, bake: Math.round(school.stats.bakeMs) };
  } } });
document.title = 'ready';
