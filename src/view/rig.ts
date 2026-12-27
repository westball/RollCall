/** Small character kit: vertex-coloured lofts skinned to bones, one draw call per character, plus the
 *  model-space posing and two-bone IK that all procedural animation uses.
 *  Bind pose: facing -Z, limbs hanging straight down, every bone unrotated. */
import * as THREE from 'three';

export type BoneRef = string | [string, string, number] | [string, number][]; // one bone, [a, b, weight of b], or up to four [bone, weight]
export interface Ring { y: number; x?: number; z?: number; rx: number; rz: number; c?: number; b?: BoneRef; sq?: number }
export type Paint = (x: number, y: number, z: number, angle: number) => number | null;

export class Joint {
  readonly bone = new THREE.Bone();
  readonly mq = new THREE.Quaternion(); readonly mp = new THREE.Vector3(); ms = 1; // model-space pose
  readonly off = new THREE.Vector3(); // current local offset; change it to stretch a limb
  readonly bind = new THREE.Vector3(); scale = 1;
  constructor(readonly name: string, readonly parent: Joint | null, readonly index: number) { this.bone.name = name; }
}

const _c = new THREE.Color(), _p = new THREE.Vector3();
export type UvFn = (x: number, y: number, z: number, u: number, v: number) => [number, number];
export interface LoftOpt {
  cap?: 'both' | 'top' | 'bottom' | 'none'; paint?: Paint; weigh?: (x: number, y: number, z: number) => BoneRef; arc?: [number, number];
  /** extra radius in metres at angle a, height y, q = 0..1 down the stack */
  disp?: (a: number, y: number, q: number) => number;
  /** surface layer and metres per tile */
  s?: number; tile?: number; m?: THREE.Matrix4; uv?: UvFn;
}
export interface Knot { p: THREE.Vector3; r: number; w?: number; c?: number; b?: BoneRef } // r = thickness radius, w = width radius
/** A point on the paint map that is plain white. */
export const WHITE_UV: [number, number] = [0.998, 0.002];

export class RigBuilder {
  joints: Joint[] = []; by = new Map<string, Joint>(); surf = 11; tile = 0.06;
  private pos: number[] = []; private col: number[] = []; private si: number[] = []; private sw: number[] = []; private idx: number[] = []; private uv: number[] = []; private duv: number[] = []; private sf: number[] = [];

  bone(name: string, parent: string | null, x: number, y: number, z: number) {
    const p = parent ? this.by.get(parent)! : null, j = new Joint(name, p, this.joints.length);
    j.bind.set(x, y, z); j.off.copy(j.bind); if (p) j.off.sub(p.bind);
    this.joints.push(j); this.by.set(name, j); return this;
  }
  /** Same skeleton, no geometry: lets several characters share one built mesh. */
  bonesOnly() { const r = new RigBuilder(); for (const j of this.joints) r.bone(j.name, j.parent?.name ?? null, j.bind.x, j.bind.y, j.bind.z); return r; }
  /** Surface layer (see detail.ts) and tile size in metres for whatever is added next. */
  on(surf: number, tile = 0.06) { this.surf = surf; this.tile = tile; return this; }
  vert(x: number, y: number, z: number, color: number, b: BoneRef, du = 0, dv = 0, uv: [number, number] = WHITE_UV) {
    this.pos.push(x, y, z); _c.setHex(color); this.col.push(_c.r, _c.g, _c.b); this.duv.push(du, dv); this.uv.push(uv[0], uv[1]); this.sf.push(this.surf);
    if (typeof b === 'string') { this.si.push(this.by.get(b)!.index, 0, 0, 0); this.sw.push(1, 0, 0, 0); }
    else if (typeof b[0] === 'string') { const k = b as [string, string, number]; this.si.push(this.by.get(k[0])!.index, this.by.get(k[1])!.index, 0, 0); this.sw.push(1 - k[2], k[2], 0, 0); }
    else { const l = b as [string, number][]; let n = 0; for (const e of l) n += e[1]; for (let i = 0; i < 4; i++) { const e = l[i]; this.si.push(e ? this.by.get(e[0])!.index : 0); this.sw.push(e ? e[1] / n : 0); } }
    return this.pos.length / 3 - 1;
  }
  /** Rows x columns of vertices from a function, triangulated. flip turns the faces over. */
  grid(nu: number, nv: number, f: (u: number, v: number) => number, flip = false) {
    const id: number[] = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) id.push(f(i / nu, j / nv));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = id[j * (nu + 1) + i], b = id[j * (nu + 1) + i + 1], c = id[(j + 1) * (nu + 1) + i], d = id[(j + 1) * (nu + 1) + i + 1]; flip ? this.idx.push(a, b, c, b, d, c) : this.idx.push(a, c, b, b, c, d); }
    return this;
  }
  /** Skin a stack of rings, listed top to bottom. Colour and bone carry over from the previous ring. */
  loft(rings: Ring[], seg = 10, o: LoftOpt = {}) {
    if (o.s !== undefined) this.on(o.s, o.tile ?? this.tile);
    const cap = o.cap ?? 'both', arc = o.arc, n = seg + 1; let prev = -1, c = 0xffffff, b: BoneRef = this.joints[0].name, run = 0;
    const first = rings[0], last = rings[rings.length - 1], fat = rings.reduce((m, r) => Math.max(m, (r.rx + r.rz) / 2), 0), rep = arc ? fat * (arc[1] - arc[0]) / this.tile : Math.max(1, Math.round(fat * Math.PI * 2 / this.tile));
    const put = (x: number, y: number, z: number, a: number, u: number, col: number, bn: BoneRef) => { _p.set(x, y, z); if (o.m) _p.applyMatrix4(o.m); return this.vert(_p.x, _p.y, _p.z, o.paint?.(_p.x, _p.y, _p.z, a) ?? col, o.weigh?.(_p.x, _p.y, _p.z) ?? bn, u * rep, run / this.tile, o.uv?.(_p.x, _p.y, _p.z, u, run)); };
    c = first.c ?? c; b = first.b ?? b;
    const top = cap === 'both' || cap === 'top' ? put(first.x ?? 0, first.y, first.z ?? 0, 0, 0.5, c, b) : -1;
    rings.forEach((r, ri) => {
      c = r.c ?? c; b = r.b ?? b; const start = this.pos.length / 3, e = 2 / (r.sq ?? 2), pr = rings[ri - 1];
      if (pr) run += Math.hypot(r.y - pr.y, (r.x ?? 0) - (pr.x ?? 0), (r.z ?? 0) - (pr.z ?? 0), r.rx - pr.rx);
      for (let i = 0; i < n; i++) {
        const a = arc ? arc[0] + (arc[1] - arc[0]) * i / seg : (i % seg) / seg * Math.PI * 2, s = Math.sin(a), k = Math.cos(a), d = o.disp?.(a, r.y, ri / (rings.length - 1)) ?? 0; // angle 0 = back (+z)
        put((r.x ?? 0) + Math.sign(s) * Math.abs(s) ** e * (r.rx + d), r.y, (r.z ?? 0) + Math.sign(k) * Math.abs(k) ** e * (r.rz + d), a, i / seg, c, b);
      }
      if (prev >= 0) for (let i = 0; i < seg; i++) this.idx.push(prev + i, start + i, start + i + 1, prev + i, start + i + 1, prev + i + 1);
      else if (top >= 0) for (let i = 0; i < seg; i++) this.idx.push(top, start + i, start + i + 1);
      prev = start;
    });
    if (cap === 'both' || cap === 'bottom') { const e = put(last.x ?? 0, last.y, last.z ?? 0, 0, 0.5, c, b); for (let i = 0; i < seg; i++) this.idx.push(e, prev + i + 1, prev + i); }
    return this;
  }
  /** A flattened tube along a path: strands, cords, straps, hems. `up` is the direction the thin side faces at the start. */
  tube(k: Knot[], seg: number, up: THREE.Vector3, o: { cap?: boolean; ridge?: number; s?: number; tile?: number; m?: THREE.Matrix4 } = {}) {
    if (o.s !== undefined) this.on(o.s, o.tile ?? this.tile);
    const T = new THREE.Vector3(), N = up.clone(), B = new THREE.Vector3(), v = new THREE.Vector3(), n = k.length; let c = 0xffffff, b: BoneRef = this.joints[0].name, prev = -1, run = 0; const wide = k.reduce((m, e) => Math.max(m, e.w ?? e.r), 0), rep = Math.max(1, Math.round(wide * 4 / this.tile));
    for (let i = 0; i < n; i++) {
      T.subVectors(k[Math.min(n - 1, i + 1)].p, k[Math.max(0, i - 1)].p).normalize(); N.addScaledVector(T, -N.dot(T)); if (N.lengthSq() < 1e-8) N.set(T.y, -T.x, 0.01); N.normalize(); B.crossVectors(T, N);
      c = k[i].c ?? c; b = k[i].b ?? b; if (i) run += k[i].p.distanceTo(k[i - 1].p); const start = this.pos.length / 3, w = k[i].w ?? k[i].r;
      for (let j = 0; j <= seg; j++) { const a = (j % seg) / seg * Math.PI * 2, s = Math.sin(a), q = Math.cos(a), rr = 1 + (o.ridge ?? 0) * Math.cos(a * 3); v.copy(k[i].p).addScaledVector(B, s * w * rr).addScaledVector(N, q * k[i].r * rr); if (o.m) v.applyMatrix4(o.m); this.vert(v.x, v.y, v.z, c, b, j / seg * rep, run / this.tile); }
      if (prev >= 0) for (let j = 0; j < seg; j++) this.idx.push(prev + j, start + j + 1, start + j, prev + j, prev + j + 1, start + j + 1);
      prev = start;
    }
    if (o.cap !== false) for (const [e, st, f] of [[k[0], prev - (n - 1) * (seg + 1), false], [k[n - 1], prev, true]] as const) { v.copy(e.p); if (o.m) v.applyMatrix4(o.m); const m = this.vert(v.x, v.y, v.z, e.c ?? c, e.b ?? b); for (let j = 0; j < seg; j++) f ? this.idx.push(m, st + j, st + j + 1) : this.idx.push(m, st + j + 1, st + j); }
    return this;
  }
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, c: number, b: BoneRef, seg = 10, rows = 6, paint?: Paint, o: LoftOpt = {}) {
    const rings: Ring[] = [];
    for (let i = 0; i <= rows; i++) { const a = i / rows * Math.PI, s = Math.max(0.02, Math.sin(a)); rings.push({ x, y: y + Math.cos(a) * ry, z, rx: rx * s, rz: rz * s, c, b }); }
    return this.loft(rings, seg, { paint, ...o });
  }
  /** Any three.js geometry, placed by a matrix. */
  geo(g: THREE.BufferGeometry, m: THREE.Matrix4, c: number, b: BoneRef, paint?: Paint) {
    const p = g.attributes.position, u = g.attributes.uv, v = new THREE.Vector3(), base = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); this.vert(v.x, v.y, v.z, paint?.(v.x, v.y, v.z, 0) ?? c, b, u ? u.getX(i) : 0, u ? u.getY(i) : 0); }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i)); else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    g.dispose(); return this;
  }
  /** Box with softened edges. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, c: number, b: BoneRef, rx = 0, ry = 0, rz = 0, uv?: UvFn) {
    const e = Math.min(w, h, d) * 0.22, m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)), inv = m.clone().invert(), v = new THREE.Vector3();
    const R = (yy: number, k: number): Ring => ({ y: yy, rx: w / 2 - k, rz: d / 2 - k, c, b, sq: 9 });
    return this.loft([R(h / 2, e), R(h / 2 - e, 0), R(-h / 2 + e, 0), R(-h / 2, e)], 12, { m, uv: uv && ((X, Y, Z, u, q) => { v.set(X, Y, Z).applyMatrix4(inv); return uv(v.x / w + 0.5, v.y / h + 0.5, v.z / d + 0.5, u, q); }) });
  }
  /** Finishes the geometry collected so far and starts a new one on the same skeleton. */
  take(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), f = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('color', f(this.col, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('duv', f(this.duv, 2)); g.setAttribute('surf', f(this.sf, 1));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', f(this.sw, 4));
    g.setIndex(this.idx); g.computeVertexNormals(); weld(g);
    this.pos = []; this.col = []; this.si = []; this.sw = []; this.idx = []; this.uv = []; this.duv = []; this.sf = []; return g;
  }
}
/** Shares normals between vertices at the same place, so texture seams and joined parts shade as one surface. */
function weld(g: THREE.BufferGeometry) {
  const p = g.attributes.position.array, n = g.attributes.normal.array as Float32Array, first = new Map<number, number>(), next = new Int32Array(p.length / 3).fill(-1);
  for (let i = 0; i < next.length; i++) { const k = (Math.round(p[i * 3] * 2e4) + 65536) * 17179869184 + (Math.round(p[i * 3 + 1] * 2e4) + 65536) * 131072 + Math.round(p[i * 3 + 2] * 2e4) + 65536, f = first.get(k); if (f === undefined) first.set(k, i); else { next[i] = next[f]; next[f] = i; } }
  const grp: number[] = [], out: number[] = [];
  for (const h of first.values()) {
    if (next[h] < 0) continue; grp.length = out.length = 0; for (let i = h; i >= 0; i = next[i]) grp.push(i);
    for (const a of grp) { let x = 0, y = 0, z = 0; for (const b of grp) if (n[a * 3] * n[b * 3] + n[a * 3 + 1] * n[b * 3 + 1] + n[a * 3 + 2] * n[b * 3 + 2] > 0.35) { x += n[b * 3]; y += n[b * 3 + 1]; z += n[b * 3 + 2]; } const l = Math.hypot(x, y, z) || 1; out.push(x / l, y / l, z / l); }
    grp.forEach((a, i) => { n[a * 3] = out[i * 3]; n[a * 3 + 1] = out[i * 3 + 1]; n[a * 3 + 2] = out[i * 3 + 2]; });
  }
}

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), q0 = new THREE.Quaternion(), eu = new THREE.Euler();
const O = new THREE.Vector3(), D = new THREE.Vector3(), E1 = new THREE.Vector3(), PO = new THREE.Vector3(), TT = new THREE.Vector3(), HZ = new THREE.Vector3();
export class Rig {
  readonly group = new THREE.Group(); readonly meshes: THREE.SkinnedMesh[] = []; readonly skeleton: THREE.Skeleton;
  private by: Map<string, Joint>;
  constructor(b: RigBuilder, parts: [THREE.BufferGeometry, THREE.Material][], radius = 2.8) {
    this.by = b.by;
    for (const j of b.joints) { j.bone.position.copy(j.off); if (j.parent) j.parent.bone.add(j.bone); }
    const root = b.joints[0].bone; root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(b.joints.map(j => j.bone));
    this.group.add(root);
    for (const [g, m] of parts) {
      const s = new THREE.SkinnedMesh(g, m); s.bind(this.skeleton, new THREE.Matrix4()); s.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), radius);
      this.meshes.push(s); this.group.add(s);
    }
  }
  j(name: string) { return this.by.get(name)!; }
  /** Pose a joint relative to its parent. Parents must be posed before children. */
  rot(name: string, x = 0, y = 0, z = 0, scale = 1): Joint { const j = this.by.get(name)!; eu.set(x, y, z, 'YXZ'); j.bone.quaternion.setFromEuler(eu); j.scale = scale; this.place(j); j.mq.multiply(j.bone.quaternion); return j; }
  /** Turn a joint about a model-aligned axis in its parent's space. */
  axis(name: string, ax: THREE.Vector3, angle: number, scale = 1): Joint { const j = this.by.get(name)!; j.bone.quaternion.setFromAxisAngle(ax, angle); j.scale = scale; this.place(j); j.mq.multiply(j.bone.quaternion); return j; }
  private place(j: Joint) { // model position, and parent rotation left in mq
    const p = j.parent;
    if (p) { j.mp.copy(j.off).multiplyScalar(p.ms).applyQuaternion(p.mq).add(p.mp); j.mq.copy(p.mq); j.ms = p.ms * j.scale; } else { j.mp.copy(j.off); j.mq.identity(); j.ms = j.scale; }
    j.bone.position.copy(j.off); j.bone.scale.setScalar(j.scale);
  }
  /** Point a joint's -Y along a model-space direction; `back` is where its +Z should lean. */
  aim(name: string, dir: THREE.Vector3, back: THREE.Vector3, scale = 1): Joint {
    const j = this.by.get(name)!; j.scale = scale; this.place(j); q0.copy(j.mq).invert();
    Y.copy(dir).normalize().negate(); Z.copy(back).addScaledVector(Y, -back.dot(Y)); if (Z.lengthSq() < 1e-5) Z.set(1, 0, 0).addScaledVector(Y, -Y.x); Z.normalize(); X.crossVectors(Y, Z);
    j.mq.setFromRotationMatrix(M.makeBasis(X, Y, Z)); j.bone.quaternion.copy(q0).multiply(j.mq); return j;
  }
  /** Two-bone IK. `pole`: model-space direction the middle joint bends toward; legs keep their back side opposite the bend. */
  ik(upper: string, lower: string, end: string, target: THREE.Vector3, pole: THREE.Vector3, leg = false, scale = 1) {
    const u = this.by.get(upper)!, l = this.by.get(lower)!, h = this.by.get(end)!; u.scale = scale; this.place(u);
    const k = u.ms, a = l.off.length() * k, b = h.off.length() * k; O.copy(u.mp);
    D.subVectors(target, O); const d = THREE.MathUtils.clamp(D.length(), Math.abs(a - b) + 0.01, a + b - 0.002); D.normalize();
    PO.copy(pole).addScaledVector(D, -pole.dot(D)); if (PO.lengthSq() < 1e-5) PO.set(0, 1, 0); PO.normalize();
    const ca = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
    E1.copy(D).multiplyScalar(ca).addScaledVector(PO, sa); TT.copy(O).addScaledVector(D, d); HZ.copy(PO).multiplyScalar(leg ? -1 : 1);
    this.aim(upper, E1, HZ, scale); E1.copy(l.off).multiplyScalar(k).applyQuaternion(u.mq).add(u.mp); this.aim(lower, D.subVectors(TT, E1), HZ);
  }
  dispose() { for (const m of this.meshes) m.geometry.dispose(); this.skeleton.dispose(); }
}

export const clamp01 = (v: number) => v < 0 ? 0 : v > 1 ? 1 : v;
export const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const damp = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));
/** Cheap smooth noise, -1..1. */
export const wob = (t: number, s = 0) => Math.sin(t * 1.3 + s * 7.1) * 0.5 + Math.sin(t * 2.17 + s * 3.7) * 0.3 + Math.sin(t * 3.9 + s * 1.9) * 0.2;

const lat = new Float32Array(4096); { let k = 99991; for (let i = 0; i < 4096; i++) { k = (k * 16807) % 2147483647; lat[i] = k / 2147483647; } }
const lt = (x: number, y: number, z: number) => lat[(x * 73 + y * 179 + z * 283) & 4095];
/** Value noise in space, 0..1. For folds, mottling and anything else that should not look drawn with a ruler. */
export function noise3(x: number, y: number, z: number) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z), l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(l(l(lt(X, Y, Z), lt(X + 1, Y, Z), u), l(lt(X, Y + 1, Z), lt(X + 1, Y + 1, Z), u), v), l(l(lt(X, Y, Z + 1), lt(X + 1, Y, Z + 1), u), l(lt(X, Y + 1, Z + 1), lt(X + 1, Y + 1, Z + 1), u), v), w);
}
const cA = new THREE.Color(), cB = new THREE.Color();
export const mixHex = (a: number, b: number, t: number) => cA.setHex(a).lerp(cB.setHex(b), clamp01(t)).getHex();
