/** Quiet help painted into the school: a chalky outline on whatever matters now, and arrows on the floor for a player who is stuck.
 *  Reads the goal; never knows where Ms. Vale is. Two quads and one instanced mesh. */
import * as THREE from 'three';
import { ANCHOR_R, DOOR_H, T3, anchorPos, lockers, openings } from '../world/level.ts';
import { STALL, type Goal, type GoalTarget } from '../game/goals.ts';
import type { AnchorId, LockerId, State, Vec2 } from '../game/types.ts';

const WARM = new THREE.Color('#ffd98c'), BLUE = new THREE.Color('#5cc4ff'), HOT = new THREE.Color('#ff9a4a'), GREEN = new THREE.Color('#7dffad');
const PAD = 0.3, GAP = 1.25, N = 14;
const damp = (a: number, b: number, k: number, dt: number) => b + (a - b) * Math.exp(-k * dt);
const ramp = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const outline = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { uHalf: { value: new THREE.Vector2(0.5, 0.5) }, uRound: { value: 0 }, uColor: { value: new THREE.Color() }, uAlpha: { value: 0 }, uTime: { value: 0 }, uSoft: { value: 0 } },
  vertexShader: `uniform vec2 uHalf; varying vec2 vP; void main() { vP = position.xy * 2. * (uHalf + ${PAD.toFixed(2)}); gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 0., 1.); }`,
  fragmentShader: `uniform vec2 uHalf; uniform float uRound, uAlpha, uTime, uSoft; uniform vec3 uColor; varying vec2 vP;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
    float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
    void main() {
      vec2 q = abs(vP) - uHalf + .05; float box = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .05, d = mix(box, length(vP) - uHalf.x, uRound);
      float along = mix(vP.x + vP.y, atan(vP.y, vP.x) * uHalf.x, uRound);
      float grit = .55 + .45 * noise(vP * 46.), hand = (noise(vec2(along * 5., 3.)) - .5) * .014;   // drawn by hand, in chalk
      float line = (1. - smoothstep(.006, .02, abs(d - .02 + hand))) * grit * (1. - uSoft * .65);
      float halo = exp(-abs(d) * 16.) * .15 + exp(-max(d, 0.) * 7.) * .05 * step(0., d);
      float sweep = 1. + .5 * exp(-pow(fract(uTime * .16 + along * .12) - .5, 2.) * 90.);
      float edge = 1. - smoothstep(.6, 1., max(abs(vP.x) - uHalf.x, abs(vP.y) - uHalf.y) / ${PAD.toFixed(2)});
      gl_FragColor = vec4(uColor * (line * .75 + halo) * sweep, uAlpha * edge);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});

interface Mark { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; id: string; k: number; face: boolean }

export class Guide {
  readonly group = new THREE.Group();
  /** full: everything. subtle: a fainter outline, no arrows. off: nothing. */
  level: 'full' | 'subtle' | 'off' = 'full';
  private marks: Mark[] = []; private arrows: THREE.InstancedMesh; private alphas: THREE.InstancedBufferAttribute; private arrowMat: THREE.ShaderMaterial;
  private show = 0; private path: Vec2[] = []; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(-Math.PI / 2, 0, 0, 'YXZ'); private p = new THREE.Vector3(); private s = new THREE.Vector3(1, 1, 1);
  private chalk: THREE.CanvasTexture;

  constructor() {
    const plane = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 2; i++) { const mesh = new THREE.Mesh(plane, outline()); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 4; this.group.add(mesh); this.marks.push({ mesh, id: '', k: 0, face: false }); }
    this.chalk = chevron();
    this.arrowMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { map: { value: this.chalk }, uColor: { value: new THREE.Color('#fff0c4') } },
      vertexShader: 'attribute float aAlpha; varying float vA; varying vec2 vUv; void main() { vA = aAlpha; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D map; uniform vec3 uColor; varying float vA; varying vec2 vUv; void main() { float a = texture2D(map, vUv).r * vA; if (a < .004) discard; gl_FragColor = vec4(uColor, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    });
    const g = new THREE.PlaneGeometry(0.46, 0.46); this.alphas = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); g.setAttribute('aAlpha', this.alphas);
    this.arrows = new THREE.InstancedMesh(g, this.arrowMat, N); this.arrows.frustumCulled = false; this.arrows.visible = false; this.arrows.renderOrder = 1; this.group.add(this.arrows);
    this.group.name = 'guide';
  }

  /** Clears everything at once, for a restart or a restore. */
  sync(_s: State) { for (const m of this.marks) { m.id = ''; m.k = 0; m.mesh.visible = false; } this.show = 0; this.path = []; this.arrows.visible = false; }

  update(s: State, goal: Goal | null, dt: number, time: number, cam: THREE.Vector3, reducedMotion: boolean) {
    const calm = s.phase === 'play' && !s.player.hidden && this.level !== 'off', mood = !calm ? 0 : (goal?.alert ? 0.4 : 1) * (this.level === 'subtle' ? 0.55 : 1);
    const door = goal?.next && goal.next.id.startsWith('door:') ? goal.next : null, thing = goal?.target && goal.target.id !== 'exit' ? goal.target : null;
    const refuge = goal?.refuge ?? null; // while hunted the outline moves to the nearest cabinet
    this.mark(this.marks[0], refuge && s.player.room === refuge.room ? refuge : door, s, refuge ? (calm ? 1 : 0) : mood * 0.62, goal, dt, time, cam, reducedMotion);
    this.mark(this.marks[1], thing, s, mood, goal, dt, time, cam, reducedMotion);
    this.trail(s, goal, this.level === 'full' ? mood : 0, dt, time, reducedMotion);
  }

  private mark(k: Mark, t: GoalTarget | null, s: State, want: number, goal: Goal | null, dt: number, time: number, cam: THREE.Vector3, still: boolean) {
    const id = t?.id ?? '', swap = id !== k.id;
    k.k = damp(k.k, swap ? 0 : want, swap ? 9 : 3.5, dt);
    if (swap && k.k < 0.03) { k.id = id; k.k = 0; if (t) this.fit(k, t, s); }
    k.mesh.visible = k.k > 0.01 && k.id !== ''; if (!k.mesh.visible) return;
    const u = k.mesh.material.uniforms; u.uTime.value = still ? 0.8 : time; u.uAlpha.value = k.k * (still ? 0.9 : 0.78 + 0.22 * Math.sin(time * 2.1));
    if (k.id.startsWith('anchor')) (u.uColor.value as THREE.Color).lerp(goal?.device === 'pulse' ? HOT : BLUE, Math.min(1, dt * 8));
    if (k.face) k.mesh.rotation.y = Math.atan2(cam.x - k.mesh.position.x, cam.z - k.mesh.position.z);
  }
  /** Fits the outline to the thing it marks. */
  private fit(k: Mark, t: GoalTarget, s: State) {
    const m = k.mesh, u = m.material.uniforms, set = (x: number, y: number, z: number, ry: number, hx: number, hy: number, round: number, c: THREE.Color, soft = 0, rx = 0) => {
      m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); (u.uHalf.value as THREE.Vector2).set(hx, hy); u.uRound.value = round; (u.uColor.value as THREE.Color).copy(c); u.uSoft.value = soft;
    };
    k.face = false;
    if (t.id in lockers) { const l = lockers[t.id as LockerId], fx = -Math.sin(l.face), fz = -Math.cos(l.face); return set(l.inside.x + fx * 0.4, 1.02, l.inside.z + fz * 0.4, l.face + Math.PI, 0.44, 1.04, 0, WARM); }
    if (t.id in anchorPos) { const a = anchorPos[t.id as AnchorId]; return set(a.x - Math.sin(a.face) * 0.16, a.y, a.z - Math.cos(a.face) * 0.16, a.face + Math.PI, ANCHOR_R + 0.17, ANCHOR_R + 0.17, 1, BLUE); }
    if (t.id.startsWith('door:')) {
      const o = openings.find(q => t.id === `door:${q.a}-${q.b}`); if (!o) return; const p = s.player.pos, x = o.axis === 'x', side = x ? Math.sign(p.x - o.x) || 1 : Math.sign(p.z - o.z) || 1;
      return set(o.x + (x ? side * 0.12 : 0), DOOR_H / 2, o.z + (x ? 0 : side * 0.12), x ? Math.PI / 2 : 0, o.w / 2 + 0.05, DOOR_H / 2 + 0.05, 0, o.b === 'exit' ? GREEN : WARM, 1);
    }
    switch (t.id) {
      case 'recorder': return set(T3.recorder.x, 1.115, T3.recorder.z + 0.05, 0, 0.56, 0.28, 0, WARM, 0, -(Math.PI / 2 - 0.67));
      case 'caster': k.face = true; return set(T3.caster.x, 1.17, T3.caster.z, 0, 0.36, 0.36, 1, BLUE, 0.3);
      case 'receiver': return set(T3.receiver.x, T3.receiver.y, 15.67, 0, 0.37, 0.37, 1, BLUE);
      case 'driver': k.face = true; return set(T3.driver.x, 1.08, 15.95, 0, 0.4, 0.4, 1, BLUE, 0.3);
      case 'lock': return set(14.34, T3.lock.y, T3.lock.z, Math.PI / 2, 0.44, 0.44, 1, HOT);
    }
  }

  private trail(s: State, goal: Goal | null, mood: number, dt: number, time: number, still: boolean) {
    const want = goal && goal.trail.length > 1 && goal.stalled >= STALL.arrows ? mood : 0;
    if (goal && goal.trail.length > 1 && (goal.trail === this.path || this.show < 0.02)) this.path = goal.trail;
    const swap = goal?.trail !== this.path;
    this.show = damp(this.show, swap ? 0 : want, swap ? 6 : 1.6, dt);
    this.arrows.visible = this.show > 0.01 && this.path.length > 1; if (!this.arrows.visible) return;
    // walk the polyline; arrows sit at fixed places on the floor and fade in ahead of the player
    const pts = this.path, p = s.player.pos, start: number[] = [0]; let me = 0, near = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1e-6, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (l * l))), d = Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
      if (d < near) { near = d; me = start[i - 1] + l * t; } start.push(start[i - 1] + l);
    }
    const end = start[start.length - 1] - 0.7, first = Math.max(1, Math.ceil((me - 0.6) / GAP));
    for (let n = 0; n < N; n++) {
      const d = (first + n) * GAP; let a = 0;
      if (d < end) {
        let i = 1; while (i < start.length - 1 && start[i] < d) i++;
        const A = pts[i - 1], B = pts[i], t = (d - start[i - 1]) / (start[i] - start[i - 1] || 1), jig = Math.sin((first + n) * 12.9) * 0.05;
        this.p.set(A.x + (B.x - A.x) * t + jig, 0.013, A.z + (B.z - A.z) * t - jig); this.e.set(-Math.PI / 2, Math.atan2(-(B.x - A.x), -(B.z - A.z)) + jig * 1.6, 0); this.m.compose(this.p, this.q.setFromEuler(this.e), this.s);
        this.arrows.setMatrixAt(n, this.m);
        a = ramp(-0.2, 1, d - me) * (1 - ramp(9, 15, d - me)) * (still ? 0.55 : 0.42 + 0.26 * Math.pow(0.5 + 0.5 * Math.sin(d * 0.9 - time * 2.6), 3));
      }
      this.alphas.setX(n, a * this.show);
    }
    this.arrows.instanceMatrix.needsUpdate = true; this.alphas.needsUpdate = true;
  }
  dispose() { for (const m of this.marks) m.mesh.material.dispose(); this.marks[0].mesh.geometry.dispose(); this.arrows.geometry.dispose(); this.arrows.dispose(); this.arrowMat.dispose(); this.chalk.dispose(); }
}

/** A chevron rubbed on with the side of a stick of chalk. Points up in texture space, which is forward on the floor. */
function chevron(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; let r = 7;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); g.lineCap = 'round';
  for (let i = 0; i < 26; i++) { const j = () => (rnd() - 0.5) * 9; g.strokeStyle = `rgba(255,255,255,${0.12 + rnd() * 0.25})`; g.lineWidth = 1.5 + rnd() * 3; g.beginPath(); g.moveTo(22 + j(), 92 + j()); g.lineTo(64 + j() * 0.5, 38 + j() * 0.6); g.lineTo(106 + j(), 92 + j()); g.stroke(); }
  const d = g.getImageData(0, 0, 128, 128); for (let i = 0; i < d.data.length; i += 4) { const v = d.data[i] * (rnd() < 0.24 ? 0.25 : 0.75 + rnd() * 0.25); d.data[i] = d.data[i + 1] = d.data[i + 2] = v; } g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
