import { describe, expect, it } from 'vitest';
import { anchorPos, lockers, openings, P, roomList } from '../src/world/level.ts';
import { buildWorld, type NavGrid } from '../src/world/nav.ts';
import { FACTS, LOCKERS, type RoomId } from '../src/game/types.ts';

const stage = (n: number) => buildWorld(new Set(FACTS.slice(0, n)));
const want: [number, RoomId[]][] = [
  [0, ['class104']],
  [1, ['class104', 'west', 'library', 'cross']],
  [2, ['class104', 'west', 'library', 'cross', 'av']],
  [3, ['class104', 'west', 'library', 'cross', 'av', 'east', 'science']],
  [7, ['class104', 'west', 'library', 'cross', 'av', 'east', 'science', 'gym']],
  [8, ['class104', 'west', 'library', 'cross', 'av', 'east', 'science', 'gym', 'exit']]
];
describe('school', () => {
  it.each(want)('opens the exact rooms after %i facts, for both actors', (n, rooms) => {
    const w = stage(n);
    for (const grid of [w.player, w.teacher]) expect([...grid.flood(P.sam)].sort()).toEqual([...rooms].sort());
  });
  it('reaches every objective and hiding place', () => {
    const w = stage(8), ok = (g: NavGrid, p: { x: number; z: number }) => { const q = g.path(P.retryDoor, p); return q && Math.hypot(q.at(-1)!.x - p.x, q.at(-1)!.z - p.z); };
    for (const id of LOCKERS) for (const g of [w.player, w.teacher]) expect(ok(g, lockers[id].stand), id).toBeLessThan(0.5);
    for (const a of Object.values(anchorPos)) expect(ok(w.player, { x: a.x - Math.sin(a.face) * 1.5, z: a.z - Math.cos(a.face) * 1.5 })).toBeLessThan(0.3);
    for (const p of [{ x: 34, z: 3 }, { x: 20, z: 16.3 }, { x: 23, z: 16.2 }, { x: 16, z: 19 }, P.escape]) expect(ok(w.player, p)).toBeLessThan(0.3);
  });
  it('smoothed paths never clip a corner', () => {
    const w = stage(8), pts = roomList.map(r => ({ x: (r.x0 + r.x1) / 2, z: r.z0 + 1.2 }));
    for (const a of pts) for (const b of pts) {
      let p = w.teacher.path(a, b)![0] && a;
      for (const q of w.teacher.path(a, b)!) { expect(w.teacher.lineClear(p, q, 0.38)).toBe(true); p = q; }
    }
  });
  it('gives the unarmed player two loops', () => {
    const without = (skip: [string, string][], n: number, from: string, to: string) => {
      const adj = openings.filter(o => (o.flag === null || FACTS.indexOf(o.flag) < n) && !skip.some(s => s[0] === o.a && s[1] === o.b));
      const seen = new Set([from]); for (let k = 0; k < 9; k++) for (const o of adj) { if (seen.has(o.a)) seen.add(o.b); else if (seen.has(o.b)) seen.add(o.a); }
      return seen.has(to);
    };
    expect(without([['west', 'library']], 1, 'west', 'library')).toBe(true);
    expect(without([['library', 'av']], 3, 'library', 'av')).toBe(true);
  });
});
