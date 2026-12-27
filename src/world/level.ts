/** Turns school.json into solids shared by rendering, collision, sight and navigation. */
import data from '../content/school.json';
import type { AnchorId, Fact, LockerId, RoomId, Vec2, Vec3 } from '../game/types.ts';

export interface Box { x0: number; z0: number; x1: number; z1: number; y0: number; y1: number; tag: string }
export interface Opening { a: RoomId; b: RoomId; x: number; z: number; w: number; flag: Fact | null; axis: 'x' | 'z' } // axis = wall normal
export interface Room { id: RoomId; x0: number; z0: number; x1: number; z1: number; h: number }

export const WALL = 0.1, DOOR_H = 2.5, CEIL = data.ceilingMeters, GYM_H = 6.5;
export const rooms = Object.fromEntries(Object.entries(data.rooms).map(([id, r]) =>
  [id, { id, x0: r[0], z0: r[1], x1: r[2], z1: r[3], h: id === 'gym' ? GYM_H : CEIL }])) as Record<RoomId, Room>;
export const roomList = Object.values(rooms);
const pt = (k: keyof typeof data.points): Vec2 => ({ x: data.points[k][0], z: data.points[k][1] });
export const P = Object.fromEntries(Object.keys(data.points).map(k => [k, pt(k as keyof typeof data.points)])) as Record<keyof typeof data.points, Vec2>;

export const openings: Opening[] = (data.openings as [RoomId, RoomId, number, number, number, Fact | null][]).map(([a, b, x, z, w, flag]) => {
  const A = rooms[a], B = rooms[b];
  return { a, b, x, z, w, flag, axis: A.x1 === B.x0 || A.x0 === B.x1 ? 'x' as const : 'z' as const };
});

/** The hiding cabinets. `face` is the outward yaw of the door; `inside` is where the player's body stands. */
export interface Locker { id: LockerId; stand: Vec2; inside: Vec2; face: number; box: Box; room: RoomId }
const LW = 0.42, LD = 0.72, LH = 2.05, H = WALL / 2;
function locker(id: LockerId, room: RoomId, side: 'n' | 's' | 'w' | 'e'): Locker {
  const s = P[id], r = rooms[room];
  const b = side === 'n' ? [s.x - LW, r.z0 + H, s.x + LW, r.z0 + H + LD] : side === 's' ? [s.x - LW, r.z1 - H - LD, s.x + LW, r.z1 - H]
    : side === 'w' ? [r.x0 + H, s.z - LW, r.x0 + H + LD, s.z + LW] : [r.x1 - H - LD, s.z - LW, r.x1 - H, s.z + LW];
  return { id, room, stand: s, inside: { x: (b[0] + b[2]) / 2, z: (b[1] + b[3]) / 2 },
    face: { n: Math.PI, s: 0, w: -Math.PI / 2, e: Math.PI / 2 }[side], box: { x0: b[0], z0: b[1], x1: b[2], z1: b[3], y0: 0, y1: LH, tag: id } };
}
export const lockers: Record<LockerId, Locker> = {
  lockerA: locker('lockerA', 'library', 'n'), lockerB: locker('lockerB', 'library', 's'),
  lockerWest: locker('lockerWest', 'west', 'w'), lockerEast: locker('lockerEast', 'east', 'e')
};

/** Shootable and usable things. Positions are sphere centres. */
export const T3 = {
  recorder: { x: P.recorder.x, y: 1.0, z: P.recorder.z },
  caster: { x: P.caster.x, y: 1.15, z: P.caster.z },
  receiver: { x: P.receiver.x, y: 1.65, z: P.receiver.z + 0.62 }, // on the front face of the safety glass
  driver: { x: P.driver.x, y: 0.8, z: P.driver.z - 0.45 }, // drawer under the receiver
  lock: { x: P.lock.x, y: 1.4, z: P.lock.z }
} satisfies Record<string, Vec3>;
/** Ring centre and the direction the ring faces. */
export const anchorPos: Record<AnchorId, Vec3 & { face: number }> = {
  anchorA: { x: 11, y: 1.5, z: 32, face: -Math.PI / 2 }, anchorB: { x: 21, y: 1.5, z: 25, face: Math.PI }, anchorC: { x: 31, y: 1.5, z: 36, face: Math.PI / 2 }
};
export const ANCHOR_R = 0.62;

const box = (x0: number, z0: number, x1: number, z1: number, y1: number, tag: string, y0 = 0): Box => ({ x0, z0, x1, z1, y0, y1, tag });
/** Bookcases, counters, bleachers and mats from the brief. */
export const cover: Box[] = (data.cover as [string, number, number, number, number, number][]).map(([r, a, b, c, d, h], i) => box(a, b, c, d, h, `cover:${r}:${i}`));
/** Furniture that blocks movement. Anything the view adds beyond this must be walk-through-safe (on walls, ceilings or under 3 cm). */
export const furniture: Box[] = [
  box(1.6, 2.1, 3.4, 3.0, 0.78, 'teacherDesk'),
  // student desks: [centre x, centre z] 0.7 wide, 0.5 deep; the student sits on the south (+z) side
  ...([[5, 5.2], [2.8, 5.0], [7.4, 4.6], [1.6, 8.2], [3.6, 8.4], [5.6, 8.6]] as const).map(([x, z], i) => box(x - 0.36, z - 0.26, x + 0.36, z + 0.26, 0.74, `desk:${i}`)),
  box(33.3, 3.65, 34.7, 4.35, 0.85, 'recorderTable'),
  box(35.2, 0.4, 35.95, 2.6, 2.1, 'avRack'),
  box(18.65, 15.65, 19.35, 16.35, 0.95, 'casterCase'),
  box(22.2, 14.7, 23.8, 15.6, 2.1, 'driverCase'),
  box(10.05, 31.4, 10.75, 32.6, 0.6, 'anchorA:base'), box(20.4, 24.05, 21.6, 24.75, 0.6, 'anchorB:base'), box(31.25, 35.4, 31.95, 36.6, 0.6, 'anchorC:base')
];

/** Walls, built once per shared edge with openings cut out. Lintels sit above doors. */
export const walls: Box[] = [], lintels: Box[] = [];
{
  for (const axis of ['x', 'z'] as const) {
    const lines = new Map<number, [number, number, number][]>();
    for (const r of roomList) for (const c of axis === 'x' ? [r.x0, r.x1] : [r.z0, r.z1]) {
      if (!lines.has(c)) lines.set(c, []);
      lines.get(c)!.push(axis === 'x' ? [r.z0, r.z1, r.h] : [r.x0, r.x1, r.h]);
    }
    for (const [c, segs] of lines) {
      const cuts = openings.filter(o => o.axis === axis && (axis === 'x' ? o.x : o.z) === c).map(o => { const m = axis === 'x' ? o.z : o.x; return [m - o.w / 2, m + o.w / 2]; });
      const pts = [...new Set([...segs.flatMap(s => [s[0], s[1]]), ...cuts.flat()])].sort((a, b) => a - b);
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1], m = (a + b) / 2;
        const h = Math.max(0, ...segs.filter(s => m > s[0] && m < s[1]).map(s => s[2]));
        if (!h) continue;
        const cut = cuts.some(k => m > k[0] && m < k[1]);
        const e = 1e-9, ext = (v: number) => cuts.some(k => Math.abs(k[0] - v) < e || Math.abs(k[1] - v) < e) ? 0 : H; // fill corners
        const [p, q] = cut ? [a, b] : [a - ext(a), b + ext(b)];
        const w = axis === 'x' ? box(c - H, p, c + H, q, h, 'wall') : box(p, c - H, q, c + H, h, 'wall');
        if (cut) lintels.push({ ...w, y0: DOOR_H, tag: 'lintel' }); else walls.push(w);
      }
    }
  }
}
export const doorBox = (o: Opening): Box => o.axis === 'x'
  ? box(o.x - H, o.z - o.w / 2, o.x + H, o.z + o.w / 2, DOOR_H, `door:${o.a}-${o.b}`) : box(o.x - o.w / 2, o.z - H, o.x + o.w / 2, o.z + H, DOOR_H, `door:${o.a}-${o.b}`);
export const isOpen = (o: Opening, facts: ReadonlySet<Fact>) => o.flag === null || facts.has(o.flag);

export const lockerBoxes = Object.values(lockers).map(l => l.box);
/** Every static solid except doors. */
export const staticSolids: Box[] = [...walls, ...lintels, ...cover, ...furniture, ...lockerBoxes];
export const solidsFor = (facts: ReadonlySet<Fact>): Box[] => [...staticSolids, ...openings.filter(o => !isOpen(o, facts)).map(doorBox)];

export function roomAt(p: Vec2): RoomId | null {
  for (const r of roomList) if (p.x >= r.x0 && p.x < r.x1 && p.z >= r.z0 && p.z < r.z1) return r.id;
  return null;
}
/** Friends' service passage: a sealed visual recess in the west wall of the west hall. Outside the playable graph. */
export const servicePassage = { x: 10, z: 13.2, w: 1.2 };
/** Outside windows used for the friends' brief returns. */
export const friendWindows = { kit: { x: 32, y: 1.7, z: 0, wall: 'n' as const }, june: { x: 32, y: 1.7, z: 21.5, wall: 'e' as const } };
