/** What the player should do next. One source for the card, the marker, the map, the floor arrows and the nudges.
 *  goalFor() is pure: it reads state and never says where Ms. Vale is. */
import { DEVICES, GOALS } from '../content/text.ts';
import { T } from '../content/tuning.ts';
import { anchorPos, isOpen, lockers, openings, rooms, T3, type Opening } from '../world/level.ts';
import { ANCHORS, FACTS, LOCKERS, type AnchorId, type Fact, type RoomId, type State, type Vec2, type Vec3, type Weapon } from './types.ts';
import { trace } from '../actors/weapons.ts';
import type { Game } from './step.ts';

export type GoalId = 'start' | Fact;
export type GoalKind = 'go' | 'use' | 'shoot' | 'hide';
export interface GoalStep { text: string; done: boolean; active: boolean }
export interface GoalTarget { id: string; pos: Vec3; room: RoomId; kind: GoalKind; label: string }
export interface Goal {
  id: GoalId; title: string; why: string; steps: GoalStep[];
  /** The thing itself. */ target: GoalTarget | null;
  /** Where to head right now: the next doorway, or the target once it is in this room. */ next: GoalTarget | null;
  /** Doorway centres between the player and the target, then the target. */ route: Vec2[];
  /** Walking distance along the route, roughly. */ distance: number;
  progress?: { n: number; of: number };
  /** Live status under the steps, such as a recharge or the seconds an open ring has left. */ tip: string | null;
  /** Survival advice while hunted. Takes over as the active step; the goal stays. */ alert: string | null;
  /** A cabinet to run for while hunted. */ refuge: GoalTarget | null;
  /** The device the active step needs. */ device: Weapon | null;
  /** Seconds without progress, and a floor path once that is long. Filled by currentGoal(). */ stalled: number; trail: Vec2[];
}
export interface GoalOptions { /** drag-look mode fires with Space */ drag?: boolean; /** stay with this anchor unless another is clearly nearer */ keep?: string | null }

const flat = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
const NAMES: Record<RoomId, string> = { class104: 'Room 104', west: 'West hall', library: 'Library', av: 'A/V booth', cross: 'Cross hall', east: 'East hall', science: 'Science', gym: 'Gym', exit: 'Exit' };
export const roomName = (r: RoomId) => NAMES[r];

/** Shortest way through open doorways. Rooms are small and convex, so centre-to-centre lines are close enough for advice. */
export function routeTo(from: Vec2, room: RoomId, to: Vec2, toRoom: RoomId, facts: ReadonlySet<Fact>): { doors: Opening[]; length: number } | null {
  if (room === toRoom) return { doors: [], length: flat(from, to) };
  const open = openings.filter(o => isOpen(o, facts)), cost = new Map<Opening, number>(), via = new Map<Opening, Opening | null>(), done = new Set<Opening>();
  for (const o of open) if (o.a === room || o.b === room) { cost.set(o, flat(from, o)); via.set(o, null); }
  let best: Opening | null = null, bestCost = Infinity;
  for (;;) {
    let cur: Opening | null = null;
    for (const [o, c] of cost) if (!done.has(o) && c < (cur ? cost.get(cur)! : Infinity)) cur = o;
    if (!cur || cost.get(cur)! >= bestCost) break;
    done.add(cur);
    const c = cost.get(cur)!;
    if (cur.a === toRoom || cur.b === toRoom) { const t = c + flat(cur, to); if (t < bestCost) { bestCost = t; best = cur; } }
    for (const o of open) if (!done.has(o) && (o.a === cur.a || o.a === cur.b || o.b === cur.a || o.b === cur.b)) {
      const t = c + flat(cur, o); if (t < (cost.get(o) ?? Infinity)) { cost.set(o, t); via.set(o, cur); }
    }
  }
  if (!best) return null;
  const doors: Opening[] = [];
  for (let o: Opening | null = best; o; o = via.get(o)!) doors.unshift(o);
  return { doors, length: bestCost };
}

const at = (id: string, pos: Vec3, room: RoomId, kind: GoalKind, label: string): GoalTarget => ({ id, pos, room, kind, label });
const cabinet = (s: State, only?: RoomId): GoalTarget | null => {
  let best: GoalTarget | null = null, d = Infinity;
  for (const id of LOCKERS) {
    const l = lockers[id]; if (only && l.room !== only) continue;
    const r = routeTo(s.player.pos, s.player.room, l.stand, l.room, s.facts); if (!r || r.length >= d) continue;
    d = r.length; const f = { x: -Math.sin(l.face), z: -Math.cos(l.face) };
    best = at(id, { x: l.inside.x + f.x * 0.36, y: 1.12, z: l.inside.z + f.z * 0.36 }, l.room, 'hide', 'Locker');
  }
  return best;
};
const ringOf = (id: AnchorId) => at(id, { ...anchorPos[id] }, 'gym', 'shoot', 'Ring');
/** An open ring wins, then the one being worked on, then the nearest. */
function pickRing(s: State, keep?: string | null): AnchorId | null {
  const left = ANCHORS.filter(a => !s.broken.has(a)); if (!left.length) return null;
  const open = left.filter(a => s.anchors[a].open > 0).sort((a, b) => s.anchors[b].open - s.anchors[a].open); if (open.length) return open[0];
  const d = (a: AnchorId) => (routeTo(s.player.pos, s.player.room, anchorPos[a], 'gym', s.facts)?.length ?? 99) - (a === keep ? 4 : 0);
  return left.reduce((a, b) => d(b) < d(a) ? b : a);
}
const secs = (t: number) => `${Math.max(1, Math.ceil(t))} s`;

export function newestFact(s: State): GoalId { return [...FACTS].reverse().find(f => s.facts.has(f)) ?? 'start'; }

export function goalFor(s: State, o: GoalOptions = {}): Goal {
  const id = newestFact(s), p = s.player, t = s.teacher, fire = o.drag ? 'Space' : 'left click', inRoom = (r: RoomId) => p.room === r;
  const E = DEVICES.echo.name, P = DEVICES.pulse.name;
  let list: [string, boolean][] = [], target: GoalTarget | null = null, tip: string | null = null, device: Weapon | null = null, progress: Goal['progress'];
  const echoTip = () => p.echoCooldown > 0 ? `${E} ready in ${secs(p.echoCooldown)}` : null;
  const pulseTip = () => p.pulseCharges < 1 ? `${P} ready in ${secs(T.pulse.recharge - p.pulseRecharge)}` : null;

  if (id === 'start') {
    const k = ['taps', 'kitHere', 'juneHere', 'yourTurn', 'samHere', 'fourthRow', 'imitation', 'whisper', 'shadow', 'turn', 'door', 'done'].indexOf(s.intro.step);
    list = [['Wait for your name', k >= 3], ['Press E to say "Here"', k >= 4]];
    if (k >= 7) list = [['Press E to say "Here"', true], ["Look at Ms. Vale's shadow on the board", k >= 9]];
  } else if (id === 'revealed') {
    target = cabinet(s, 'library');
    const lib = inRoom('library'), hid = !!p.hidden && lockers[p.hidden].room === 'library';
    list = [['Run to the library, under the open book sign', lib || hid], ['Get a tall bookcase between you and her', hid || (lib && !t.canSee && t.recog < 0.2)], ['Press E at a green locker to hide', hid]];
    if (hid) list = [['Hide in a green locker', true], ['Stay still until she leaves', t.lesson === 'leave'], ['Wait for two taps from your friends', false]];
    else if (!lib) tip = 'Hold Shift to sprint';
  } else if (id === 'lessonDone') {
    target = at('recorder', { ...T3.recorder, y: 1.15 }, 'av', 'use', 'Tape recorder');
    list = [['Go through the A/V booth door in the library', inRoom('av')], ['Press E at the tape recorder', false]];
  } else if (id === 'powered') {
    target = at('caster', T3.caster, 'science', 'use', 'Echo Caster');
    list = [['Follow the blue Science signs', inRoom('science')], ['Take the Echo Caster from the cracked case (E)', false]];
  } else if (id === 'hasEcho') {
    target = at('receiver', T3.receiver, 'science', 'shoot', 'Blue ring'); device = 'echo';
    list = [['Go back to Science', inRoom('science')], ['Choose the Echo Caster (1)', p.weapon === 'echo'], [`Shoot the blue ring on the glass case (${fire})`, false]]; tip = echoTip();
    if (inRoom('science')) list.shift();
  } else if (id === 'caseOpen') {
    target = at('driver', { ...T3.driver, y: 1.05, z: T3.driver.z + 0.3 }, 'science', 'use', 'Pulse Driver');
    list = [['Go back to Science', inRoom('science')], ['Take the Pulse Driver from the open drawer (E)', false]]; if (inRoom('science')) list.shift();
  } else if (id === 'hasPulse') {
    target = at('lock', T3.lock, 'science', 'shoot', 'Orange lock'); device = 'pulse';
    list = [['Find the orange lock on the west side of Science', inRoom('science') && flat(p.pos, T3.lock) < 9], ['Choose the Pulse Driver (2)', p.weapon === 'pulse'], [`Shoot the lock (${fire})`, false]]; tip = pulseTip();
  } else if (id === 'lockBroken') {
    const ring = pickRing(s, o.keep)!, open = s.anchors[ring].open; target = ringOf(ring); device = open > 0 ? 'pulse' : 'echo';
    list = [['Go to the gym, under the red Gym signs', inRoom('gym') || s.broken.size > 0], [`Shoot a ring with the ${E} (1) to open it`, open > 0], [`Shoot its orange core with the ${P} (2)`, false]];
    progress = { n: s.broken.size, of: 3 };
    tip = open > 0 ? pulseTip() ?? `Ring open for ${secs(open)}` : inRoom('gym') ? echoTip() ?? (p.pulseCharges < 1 ? pulseTip() : null) : null;
  } else if (id === 'defeated') {
    target = at('exit', { x: 21, y: 1.5, z: 42 }, 'exit', 'go', 'Exit');
    list = [['Go through the green exit behind the mats', inRoom('exit')], ['Meet Kit and June', false]];
  }

  const way = target && routeTo(p.pos, p.room, target.pos, target.room, s.facts);
  // on the threshold already: point past this door
  const doors = way?.doors ?? [], past = doors.length > 0 && flat(p.pos, doors[0]) < 2.2, across = (o: Opening, r: RoomId) => o.a === r ? o.b : o.a;
  const door = past ? doors[1] : doors[0], here = past ? across(doors[0], p.room) : p.room, beyond = door && across(door, here);
  const next = target && (door ? at(`door:${door.a}-${door.b}`, { x: door.x, y: 1.5, z: door.z }, p.room, 'go', NAMES[beyond!]) : target);

  // hunted: say how to live, keep the goal on the card
  let alert: string | null = null, refuge: GoalTarget | null = null;
  if (s.phase === 'play' && id !== 'escaped' && id !== 'defeated') {
    if (p.hidden && t.mode === 'inspect' && t.inspecting === p.hidden) alert = flat(t.pos, lockers[p.hidden].stand) > 1.6 ? 'She saw you get in. Press E and run!' : 'She has the handle';
    else if (!p.hidden && (t.mode === 'chase' || t.reach > 0) && s.facts.has('lessonDone')) {
      refuge = cabinet(s); if (refuge && refuge.room === 'gym') refuge = null;
      alert = s.facts.has('hasPulse') && t.immune <= 0 && p.pulseCharges > 0 ? `Stun her with the ${P} (2), then run` : inRoom('gym') ? 'Run! Get the bleachers between you' : 'Run! Turn a corner, then hide in a green locker';
    }
  }
  const live = alert ? -1 : list.findIndex(x => !x[1]);
  return {
    id, ...GOALS[id], steps: list.map(([text, done], i) => ({ text, done, active: i === live })), target, next: next || null,
    route: target ? [...(way?.doors ?? []).map(d => ({ x: d.x, z: d.z })), { x: target.pos.x, z: target.pos.z }] : [], distance: way?.length ?? 0,
    progress, tip, alert, refuge, device, stalled: 0, trail: []
  };
}

// ---- progress watch: how long since the player got anywhere ------------------------------------------------------
export interface Track { key: string; best: number; idle: number; keep: string | null; trail: Vec2[]; trailKey: string; trailTick: number; nudgeAt: number }
export const newTrack = (): Track => ({ key: '', best: Infinity, idle: 0, keep: null, trail: [], trailKey: '', trailTick: -1e9, nudgeAt: 45 });
/** Seconds without progress before the floor arrows appear, and before a friend speaks up. */
export const STALL = { arrows: 12, nudge: 45 };

/** Called by the simulation every quarter second. Returns the goal id when a friend should speak. */
export function watchProgress(g: Game, dt: number): Goal | null {
  const s = g.state, k = g.track, goal = goalFor(s, { keep: k.keep });
  if (goal.target?.id.startsWith('anchor')) k.keep = goal.target.id;
  const key = `${goal.id}:${goal.target?.id}:${goal.steps.filter(x => x.done).length}`;
  if (key !== k.key) { // the first run gets its arrows early: she is right behind
    Object.assign(k, { key, best: goal.distance, idle: goal.id === 'revealed' ? (s.assist ? STALL.arrows : 9.5) : 0, nudgeAt: STALL.nudge }); return null;
  }
  if (goal.distance < k.best - 1.5) { k.best = goal.distance; k.idle = goal.id === 'revealed' ? Math.max(k.idle, 9.5) : 0; k.nudgeAt = STALL.nudge; }
  const busy = !goal.target || s.player.hidden || goal.alert || s.phase !== 'play' || s.scan.phase === 'listen';
  if (!busy) k.idle += dt;
  if (k.idle < k.nudgeAt || busy) return null;
  k.nudgeAt = k.idle + STALL.nudge * 2; // say it again only after a good while
  return goal;
}
export function nudgeLine(g: Goal, s: State): string | null {
  switch (g.id) {
    case 'revealed': return 'nudgeHide'; case 'lessonDone': return 'nudgeTape'; case 'powered': return 'nudgeScience'; case 'hasEcho': return 'nudgeGlass';
    case 'caseOpen': return 'nudgeDrawer'; case 'hasPulse': return 'nudgeLock'; case 'lockBroken': return s.player.room === 'gym' ? 'nudgeRings' : 'nudgeGym'; case 'defeated': return 'nudgeExit';
    default: return null;
  }
}
/** The goal with session context: which ring is being worked on, how long since progress, and the path to draw. Does not change gameplay. */
export function currentGoal(g: Game, o: GoalOptions = {}): Goal {
  const s = g.state, k = g.track, goal = goalFor(s, { keep: k.keep, ...o });
  goal.stalled = k.idle;
  if (goal.target && k.idle >= STALL.arrows - 1 && s.phase === 'play') {
    const key = goal.target.id, p = s.player.pos;
    const off = k.trail.length ? Math.min(...k.trail.map((q, i) => i ? segDist(p, k.trail[i - 1], q) : flat(p, q))) : Infinity;
    if (key !== k.trailKey || (off > 2.5 && s.tick - k.trailTick > 60)) {
      const path = g.world.player.path(p, standFor(goal.target)) ?? []; // from where they were, so arrows stay put on the floor
      Object.assign(k, { trail: path.length ? [{ ...p }, ...path] : [], trailKey: key, trailTick: s.tick });
    }
    goal.trail = k.trail;
  } else if (k.trailKey) { k.trail = []; k.trailKey = ''; }
  return goal;
}
function segDist(p: Vec2, a: Vec2, b: Vec2) {
  const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}
/** A place on the floor from which the target can be used or shot. */
export function standFor(t: GoalTarget): Vec2 {
  if (t.id in lockers) return lockers[t.id as keyof typeof lockers].stand;
  if (t.id in anchorPos) { const a = anchorPos[t.id as AnchorId]; return { x: a.x - Math.sin(a.face) * 3, z: a.z - Math.cos(a.face) * 3 }; }
  switch (t.id) {
    case 'recorder': return { x: T3.recorder.x, z: 4.9 }; case 'caster': return { x: T3.caster.x, z: 17 }; case 'receiver': return { x: T3.receiver.x, z: 17.2 };
    case 'driver': return { x: T3.driver.x, z: 16.2 }; case 'lock': return { x: 16.6, z: T3.lock.z }; default: return { x: t.pos.x, z: Math.min(t.pos.z, rooms.exit.z0 + 2) };
  }
}

// ---- what the crosshair is on ----------------------------------------------------------------------------------
export interface Aim { text: string; ready: boolean; device: Weapon }
/** Which device works on what the player is pointing at. Null when it is nothing a device affects. */
export function aimFor(g: Game, drag = false): Aim | null {
  const s = g.state, p = s.player;
  if (s.phase !== 'play' || p.hidden || !s.facts.has('hasEcho')) return null;
  const hit = trace(g, T.echo.range).hit; if (!hit || hit.kind === 'surface') return null;
  const fire = drag ? 'Space' : 'click', inRange = hit.t * T.echo.range <= T.pulse.range, pulse = s.facts.has('hasPulse');
  const need = (device: Weapon, text: string, ready = false): Aim => ({ device, text, ready });
  const echo = () => p.weapon !== 'echo' ? need('echo', 'Echo Caster first: press 1') : p.echoCooldown > 0 ? need('echo', `Echo ready in ${secs(p.echoCooldown)}`) : need('echo', `Fire Echo: ${fire}`, true);
  const beam = (verb: string, left = '') => p.weapon !== 'pulse' ? need('pulse', `${left ? 'Now Pulse' : 'Pulse Driver'}: press 2${left}`) : !inRange ? need('pulse', 'Too far for Pulse') : p.pulseCharges < 1 ? need('pulse', `Pulse ready in ${secs(T.pulse.recharge - p.pulseRecharge)}`) : need('pulse', `${verb}: ${fire}${left}`, true);
  if (hit.kind === 'receiver') return s.facts.has('caseOpen') ? null : echo();
  if (hit.kind === 'lock') return pulse ? beam('Fire Pulse') : need('pulse', 'Locked. You need the Pulse Driver');
  if (hit.kind === 'anchor') { const open = s.anchors[hit.id].open; return open > 0 ? beam('Now Pulse', `, ${secs(open)}`) : echo(); }
  if (!pulse) return null;
  return s.teacher.mode === 'stunned' ? null : s.teacher.immune > 0 ? need('pulse', 'White ring: no stun yet') : beam('Stun her');
}
