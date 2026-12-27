/** Light for fine geometry. Baking every vertex of a chair is wasteful, so each prop gets a few baked probes on the faces
 *  of its bounding box, and its vertices blend them by normal and height. A re-bake then costs microseconds per prop. */
import * as THREE from 'three';
import type { RoomId } from '../game/types.ts';
import { Part } from './build.ts';

interface Obj { p: Part; a: number; b: number; base: number; levels: number; y0: number; y1: number }
interface Room { probe: Part; objs: Obj[]; lamps: Map<number, number>; seen: number }
export class Cubes {
  private rooms = new Map<RoomId, Room>(); private at = new Map<Part, number>();
  private room(id: RoomId): Room {
    let r = this.rooms.get(id); if (!r) this.rooms.set(id, r = { probe: new Part(id, 'probe', 'probe'), objs: [], lamps: new Map(), seen: -1 }); return r;
  }
  private point(p: Part, x: number, y: number, z: number, n: [number, number, number], emit = -1) { p.pos.push(x, y, z); p.nor.push(...n); p.uv.push(0, 0); p.col.push(1, 1, 1); p.emit.push(emit); return p.emit.length - 1; }
  /** Register vertices added to these parts as one lit object. */
  add(id: RoomId, spans: { p: Part; a: number; b: number }[]) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], r = this.room(id); spans = spans.filter(s => s.b > s.a); if (!spans.length) return;
    for (const { p, a, b } of spans) for (let i = a; i < b; i++) {
      for (let k = 0; k < 3; k++) { const v = p.pos[i * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
      const e = p.emit[i]; if (e >= 0) { let q = r.lamps.get(e); if (q === undefined) r.lamps.set(e, q = this.point(r.probe, p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2], [0, 1, 0], e)); p.emit[i] = q; }
    }
    const cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2, h = hi[1] - lo[1], levels = h > 1.5 ? 3 : h > 0.6 ? 2 : 1, base = r.probe.emit.length;
    for (let l = 0; l < levels; l++) {
      const y = levels === 1 ? (lo[1] + hi[1]) / 2 : lo[1] + h * (0.06 + 0.88 * l / (levels - 1));
      this.point(r.probe, hi[0], y, cz, [1, 0, 0]); this.point(r.probe, lo[0], y, cz, [-1, 0, 0]); this.point(r.probe, cx, y, hi[2], [0, 0, 1]); this.point(r.probe, cx, y, lo[2], [0, 0, -1]);
    }
    this.point(r.probe, cx, hi[1], cz, [0, 1, 0]); this.point(r.probe, cx, lo[1], cz, [0, -1, 0]);
    for (const { p, a, b } of spans) r.objs.push({ p, a, b, base, levels, y0: lo[1], y1: hi[1] });
  }
  /** Where this part's vertices start inside the mesh that draws it. */
  place(p: Part, from: number) { this.at.set(p, from); }
  finish(): Part[] {
    return [...this.rooms.values()].map(({ probe }) => { const n = probe.emit.length; probe.bakeAttr = new THREE.BufferAttribute(new Float32Array(n * 3), 3); probe.dirAttr = new THREE.BufferAttribute(new Float32Array(n * 4), 4); return probe; });
  }
  /** Spread newly baked probes over their props. */
  refresh() {
    for (const r of this.rooms.values()) {
      const { probe } = r; if (r.seen === probe.bakeAttr.version) continue; r.seen = probe.bakeAttr.version;
      const P = probe.bakeAttr.array as Float32Array, D = probe.dirAttr.array as Float32Array, done = new Set<Part>();
      for (const o of r.objs) {
        const { p, base, levels: L } = o, off = this.at.get(p) ?? 0, B = p.bakeAttr.array as Float32Array, E = p.dirAttr.array as Float32Array, k = (L - 1) / Math.max(1e-6, o.y1 - o.y0), N = p.nor, Y = p.pos, top = base + L * 4; done.add(p);
        for (let i = o.a; i < o.b; i++) {
          const j = i * 3, w = (off + i) * 3, u = (off + i) * 4, e = p.emit[i];
          if (e >= 0) { B[w] = P[e * 3]; B[w + 1] = P[e * 3 + 1]; B[w + 2] = P[e * 3 + 2]; E[u] = E[u + 1] = E[u + 2] = 0; E[u + 3] = -1; continue; }
          const nx = N[j], ny = N[j + 1], nz = N[j + 2], x2 = nx * nx, y2 = ny * ny, z2 = nz * nz;
          let l0 = 0, l1 = 0, f = 0; if (L > 1) { const t = (Y[j + 1] - o.y0) * k; l0 = Math.min(L - 2, Math.max(0, Math.floor(t))); l1 = l0 + 1; f = Math.min(1, Math.max(0, t - l0)); }
          const ix = nx > 0 ? 0 : 1, iz = nz > 0 ? 2 : 3, a = base + l0 * 4 + ix, b = base + l1 * 4 + ix, c = base + l0 * 4 + iz, d = base + l1 * 4 + iz, q = ny > 0 ? top : top + 1, g = 1 - f;
          for (let s = 0; s < 3; s++) B[w + s] = x2 * (P[a * 3 + s] * g + P[b * 3 + s] * f) + z2 * (P[c * 3 + s] * g + P[d * 3 + s] * f) + y2 * P[q * 3 + s];
          for (let s = 0; s < 4; s++) E[u + s] = x2 * (D[a * 4 + s] * g + D[b * 4 + s] * f) + z2 * (D[c * 4 + s] * g + D[d * 4 + s] * f) + y2 * D[q * 4 + s];
        }
      }
      for (const p of done) p.bakeAttr.needsUpdate = p.dirAttr.needsUpdate = true;
    }
  }
}
