/** Segment queries against boxes, spheres and upright cylinders. All return the hit fraction 0..1, or null. */
import type { Box } from './level.ts';
import type { Vec2, Vec3 } from '../game/types.ts';

export function segBox(a: Vec3, b: Vec3, k: Box): number | null {
  let t0 = 0, t1 = 1;
  const slab = (o: number, d: number, lo: number, hi: number) => {
    if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
    let p = (lo - o) / d, q = (hi - o) / d;
    if (p > q) [p, q] = [q, p];
    if (p > t0) t0 = p;
    if (q < t1) t1 = q;
    return t0 <= t1;
  };
  return slab(a.x, b.x - a.x, k.x0, k.x1) && slab(a.z, b.z - a.z, k.z0, k.z1) && slab(a.y, b.y - a.y, k.y0, k.y1) ? t0 : null;
}
export function firstBox(a: Vec3, b: Vec3, boxes: readonly Box[], ignore?: string): { t: number; box: Box } | null {
  let best: { t: number; box: Box } | null = null;
  for (const box of boxes) {
    if (ignore && box.tag === ignore) continue;
    const t = segBox(a, b, box);
    if (t !== null && (!best || t < best.t)) best = { t, box };
  }
  return best;
}
export function clear(a: Vec3, b: Vec3, boxes: readonly Box[], ignore?: string): boolean {
  for (const k of boxes) if (k.tag !== ignore && segBox(a, b, k) !== null) return false;
  return true;
}
export function segSphere(a: Vec3, b: Vec3, c: Vec3, r: number): number | null {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, ox = a.x - c.x, oy = a.y - c.y, oz = a.z - c.z;
  const A = dx * dx + dy * dy + dz * dz, B = ox * dx + oy * dy + oz * dz, C = ox * ox + oy * oy + oz * oz - r * r;
  if (C <= 0) return 0;
  const D = B * B - A * C;
  if (D < 0 || A < 1e-12) return null;
  const t = (-B - Math.sqrt(D)) / A;
  return t >= 0 && t <= 1 ? t : null;
}
export function segCylinder(a: Vec3, b: Vec3, c: Vec2, r: number, h: number): number | null {
  const dx = b.x - a.x, dz = b.z - a.z, ox = a.x - c.x, oz = a.z - c.z;
  const A = dx * dx + dz * dz, B = ox * dx + oz * dz, C = ox * ox + oz * oz - r * r, D = B * B - A * C;
  if (A < 1e-12 || D < 0) return null;
  const t = C <= 0 ? 0 : (-B - Math.sqrt(D)) / A, y = a.y + (b.y - a.y) * t;
  return t >= 0 && t <= 1 && y >= 0 && y <= h ? t : null;
}
/** Pushes a circle out of every box that touches its body height. */
export function slide(p: Vec2, r: number, boxes: readonly Box[]): void {
  for (let pass = 0; pass < 3; pass++) {
    let hit = false;
    for (const k of boxes) {
      if (k.y0 > 1.9) continue;
      const cx = Math.max(k.x0, Math.min(p.x, k.x1)), cz = Math.max(k.z0, Math.min(p.z, k.z1));
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r - 1e-9) continue;
      hit = true;
      if (d2 > 1e-12) { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; continue; }
      const out = [p.x - k.x0, k.x1 - p.x, p.z - k.z0, k.z1 - p.z], i = out.indexOf(Math.min(...out));
      if (i === 0) p.x = k.x0 - r; else if (i === 1) p.x = k.x1 + r; else if (i === 2) p.z = k.z0 - r; else p.z = k.z1 + r;
    }
    if (!hit) return;
  }
}
