/** The one pursuer. She acts only on what she saw, heard or remembers; nothing here reads a hidden player's position. */
import { T, TICK } from '../content/tuning.ts';
import { CAPTURE } from '../content/text.ts';
import { lockers, roomAt } from '../world/level.ts';
import { clear, slide } from '../world/rays.ts';
import type { Evidence, LockerId, RoomId, TeacherMode, Vec2 } from '../game/types.ts';
import { addFact, angle, emit, head, say } from '../game/story.ts';
import { random } from '../game/rng.ts';
import { aimOf, eyeOf } from './weapons.ts';
import type { Game } from '../game/step.ts';

/** Working memory that never needs saving or drawing. */
export interface Ai {
  goal: Vec2 | null; replan: number; stall: number; wait: number; look: number;
  points: Vec2[]; // search corners still to check
  handle: number; emerge: number; pendingLesson: boolean; lastPatrol: number;
  sawAt: number; spokeAt: number; reachCool: number;
  lead: 'sight' | 'sound' | 'scan'; // what first put her on the player's trail
  patrolTo: Vec2 | null;
  said: Set<string>; stamps: Map<string, number>;
}
export const newAi = (): Ai => ({ goal: null, replan: 0, stall: 0, wait: 0, look: 0, points: [], handle: 0, emerge: T.teacher.emergeSeconds, pendingLesson: false, lastPatrol: -1, sawAt: -1e9, spokeAt: -1e9, reachCool: 0, lead: 'sight', patrolTo: null, said: new Set(), stamps: new Map() });

const PATROL: [RoomId, number, number][] = [
  ['class104', 8.5, 7], ['west', 12, 3], ['west', 12.6, 12], ['west', 12.4, 21], ['library', 15, 8], ['library', 18.8, 4], ['library', 18.8, 8.4], ['library', 24, 2.6], ['library', 26.4, 5.5],
  ['cross', 16.5, 12], ['cross', 26, 12], ['av', 31, 6.5], ['av', 33, 8.4], ['east', 30, 12.6], ['east', 30, 21.5], ['science', 16.5, 21.5], ['science', 21, 21], ['science', 26, 16.5], ['science', 21, 17.2],
  ['gym', 12.6, 26.2], ['gym', 29.4, 26.2], ['gym', 20.5, 31], ['gym', 13, 38], ['gym', 29, 38.4], ['gym', 23.4, 34]
];
/** How much each room interests her, by story phase only. */
function roomWeight(g: Game, r: RoomId): number {
  const has = g.state.facts.has.bind(g.state.facts);
  if (has('lockBroken')) return ({ gym: 2.2, west: 1.2, east: 1.2, science: 0.6, cross: 0.4, library: 0.2, av: 0.1, class104: 0.1, exit: 0 })[r];
  if (has('hasEcho')) return ({ science: 1.3, east: 1.4, cross: 1, west: 0.6, library: 0.6, av: 0.5, class104: 0.1, gym: 0, exit: 0 })[r];
  if (has('powered')) return ({ science: 0.9, east: 1, cross: 1.2, west: 0.8, library: 1, av: 0.6, class104: 0.1, gym: 0, exit: 0 })[r];
  return ({ west: 1.4, cross: 1.2, class104: 0.5, library: 0.5, av: 0.15, science: 0, east: 0, gym: 0, exit: 0 })[r];
}

export function setMode(g: Game, mode: TeacherMode) {
  const t = g.state.teacher;
  if (t.mode !== mode) emit(g, { type: 'teacherMode', mode });
  t.mode = mode; t.t = 0; t.path = []; g.ai.goal = null; g.ai.patrolTo = null; g.ai.wait = 0; g.ai.stall = 0; g.ai.handle = 0;
  if (mode !== 'inspect') t.inspecting = null;
  if (mode !== 'lesson') { t.lesson = null; t.lessonT = 0; }
}
const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
const active = (g: Game) => g.state.facts.has('revealed') && !['attendance', 'defeated', 'absent'].includes(g.state.teacher.mode) && g.state.grace <= 0;

/** One unobstructed ray to head or torso, inside the cone. A hidden player is never visible. */
export function sees(g: Game): boolean {
  const { teacher: t, player: p } = g.state;
  if (p.hidden || !active(g) || t.mode === 'stunned') return false;
  const d = dist(t.pos, p.pos);
  if (d > T.teacher.sight) return false;
  const to = Math.atan2(-(p.pos.x - t.pos.x), -(p.pos.z - t.pos.z));
  if (d > 0.3 && Math.abs(angle(to - t.yaw)) > T.teacher.coneDeg * Math.PI / 360) return false;
  const eye = { x: t.pos.x, y: T.teacher.eye, z: t.pos.z };
  return clear(eye, eyeOf(g), g.world.solids) || clear(eye, { x: p.pos.x, y: p.eye * 0.62, z: p.pos.z }, g.world.solids);
}
function lit(g: Game): boolean {
  const { teacher: t, player: p } = g.state;
  if (!p.light || p.hidden) return false;
  const e = eyeOf(g), f = aimOf(p.yaw, p.pitch), d = { x: t.pos.x - e.x, y: 1.3 - e.y, z: t.pos.z - e.z }, l = Math.hypot(d.x, d.y, d.z);
  return l < 14 && (d.x * f.x + d.y * f.y + d.z * f.z) / l > 0.95;
}

const HEARS: TeacherMode[] = ['patrol', 'investigate', 'search', 'chase', 'stunned', 'emerging'];
function remember(g: Game, pos: Vec2, source: Evidence['source'], locker: LockerId | null = null) {
  g.state.teacher.evidence = { pos: { x: pos.x, z: pos.z }, tick: g.state.tick, source, locker };
}
/** A noise at `pos` that carries `radius` metres along open paths. */
export function hear(g: Game, pos: Vec2, radius: number, source: Evidence['source']) {
  const t = g.state.teacher;
  if (!active(g) || !HEARS.includes(t.mode)) return;
  if (t.mode === 'chase' && t.canSee) return; // a visible target always wins
  if (t.evidence?.locker) return; // so does a door she watched close
  if (g.world.player.distance(t.pos, pos, radius) > radius) return;
  remember(g, pos, source);
  g.ai.lead = source === 'scan' ? 'scan' : 'sound';
  if (t.mode === 'stunned' || t.mode === 'emerging') return;
  // sound alone keeps a full-speed chase going for four seconds, then she slows to listen
  if (t.mode === 'chase' && g.state.tick - g.ai.sawAt < 240) { g.ai.goal = null; return; }
  if (t.mode !== 'investigate') setMode(g, 'investigate');
  g.ai.goal = null; g.ai.wait = 0;
}
/** Things she is drawn to regardless of distance (a dying anchor). */
export function lure(g: Game, pos: Vec2, source: Evidence['source']) { hear(g, pos, Infinity, source); }

/** The first offence in a listening window sends one fixed clue. */
export function scanOffence(g: Game) {
  const s = g.state;
  if (s.scan.phase !== 'listen' || s.scan.clueSent) return;
  s.scan.clueSent = true;
  emit(g, { type: 'scanClue', at: head(s.player.pos, 1) });
  hear(g, s.player.pos, Infinity, 'scan');
}
export function witness(g: Game, id: LockerId) {
  remember(g, lockers[id].stand, 'sight', id);
  setMode(g, 'inspect');
  g.state.teacher.inspecting = id;
}
/** Turns her toward a sound without moving her. */
export function lookAt(g: Game, p: Vec2) {
  const t = g.state.teacher;
  if (!t.canSee) t.yaw += angle(Math.atan2(-(p.x - t.pos.x), -(p.z - t.pos.z)) - t.yaw) * 0.6;
}

// ---- first hide -------------------------------------------------------------------------------------------------
const AISLE: Partial<Record<LockerId, Vec2>> = { lockerA: { x: 18.6, z: 2.75 }, lockerB: { x: 24.9, z: 7.3 } };
export function startLesson(g: Game) {
  const t = g.state.teacher;
  if (t.mode === 'emerging' || t.mode === 'stunned') { g.ai.pendingLesson = true; return; }
  g.ai.pendingLesson = false;
  t.evidence = null; t.reach = 0;
  setMode(g, 'lesson');
  t.lesson = 'walk'; t.lessonT = 0;
}
function stepLesson(g: Game) {
  const s = g.state, t = s.teacher, p = s.player, was = t.lessonT;
  t.lessonT += TICK;
  const at = (x: number) => was < x && t.lessonT >= x;
  const next = (l: typeof t.lesson) => { t.lesson = l; t.lessonT = 0; t.path = []; g.ai.goal = null; };
  if (!p.hidden || lockers[p.hidden].room !== 'library') { setMode(g, 'search'); searchFrom(g, t.pos); return; } // left early: try again
  const l = lockers[p.hidden];
  const facing = Math.atan2(-(l.stand.x - t.pos.x), -(l.stand.z - t.pos.z));
  if (t.lesson === 'walk') {
    if (go(g, AISLE[l.id]!, dist(t.pos, l.stand) > 7 ? 3 : T.teacher.patrol)) next('book');
  } else if (t.lesson === 'book') {
    turn(t, facing + 0.9, 3);
    if (at(1.8)) emit(g, { type: 'bookFixed' });
    if (t.lessonT > 3.4) next('call');
  } else if (t.lesson === 'call') {
    turn(t, facing, 2);
    if (at(0.1)) emit(g, { type: 'bell' });
    if (at(1.6)) say(g, 'aisleSam', head(t.pos));
    if (t.lessonT > 4.2) next('leave');
  } else {
    const away = go(g, { x: 12.4, z: 12 }, 2);
    if (away || t.lessonT > 5) {
      const by = { x: l.stand.x + 0.9, y: 1.2, z: l.inside.z };
      emit(g, { type: 'taps', at: by });
      emit(g, { type: 'noteOut', at: by });
      addFact(g, 'lessonDone');
      setMode(g, 'patrol'); g.ai.patrolTo = { x: 12.4, z: 12 };
    }
  }
}

// ---- movement ---------------------------------------------------------------------------------------------------
function turn(t: Game['state']['teacher'], yaw: number, rate: number) {
  const d = angle(yaw - t.yaw);
  t.yaw = angle(t.yaw + Math.sign(d) * Math.min(Math.abs(d), rate * TICK));
}
/** Walks toward `goal`; true on arrival. Replans on target change or stall, at most five times a second. */
function go(g: Game, goal: Vec2, speed: number): boolean {
  const t = g.state.teacher, ai = g.ai;
  if (dist(t.pos, goal) < 0.15) { t.path = []; ai.goal = null; t.speed = 0; return true; }
  ai.replan -= TICK;
  if ((!ai.goal || dist(ai.goal, goal) > 0.2 || !t.path.length) && ai.replan <= 0) {
    ai.replan = 0.2; ai.goal = { ...goal };
    const path = g.world.teacher.path(t.pos, goal);
    if (!path) { t.path = []; ai.stall = 2; return true; } // unreachable: treat as arrived and let the state move on
    t.path = path;
  }
  if (!t.path.length) return false;
  const before = { ...t.pos };
  let step = speed * TICK;
  const w = t.path[0], want = Math.atan2(-(w.x - t.pos.x), -(w.z - t.pos.z)), off = Math.abs(angle(want - t.yaw));
  turn(t, want, speed > 3 ? 9 : 5);
  step *= Math.max(0.25, Math.cos(Math.min(off, Math.PI / 2)));
  while (step > 0 && t.path.length) {
    const q = t.path[0], d = dist(t.pos, q);
    if (d <= step) { t.pos.x = q.x; t.pos.z = q.z; step -= d; t.path.shift(); }
    else { t.pos.x += (q.x - t.pos.x) / d * step; t.pos.z += (q.z - t.pos.z) / d * step; step = 0; }
  }
  slide(t.pos, T.teacher.radius, g.world.solids);
  const moved = dist(before, t.pos);
  t.speed = moved / TICK;
  const strides = Math.floor(t.travelled / 0.8);
  t.travelled += moved;
  if (Math.floor(t.travelled / 0.8) > strides) emit(g, { type: 'step', who: 'teacher', at: { x: t.pos.x, y: 0, z: t.pos.z }, gait: speed > 3 ? 'sprint' : 'walk' });
  ai.stall = moved < speed * TICK * 0.1 ? ai.stall + TICK : 0;
  if (ai.stall > 1) { ai.stall = 0; ai.goal = null; ai.replan = 0; t.path = []; }
  if (!t.path.length && dist(t.pos, goal) > 0.15) return dist(t.pos, goal) < 0.9; // goal sits inside a margin we cannot enter
  return dist(t.pos, goal) < 0.15;
}

// ---- decisions --------------------------------------------------------------------------------------------------
/** Two reachable corners near the evidence. Ties are broken by the seed, never by where the player is. */
function searchFrom(g: Game, pos: Vec2) {
  const near = PATROL.map(([, x, z]) => ({ x, z })).filter(q => dist(q, pos) > 1.2 && dist(q, pos) < 10)
    .map(q => ({ q, d: g.world.teacher.distance(pos, q, 11) + random(g.state) * 2.5 })).filter(e => e.d < Infinity).sort((a, b) => a.d - b.d);
  g.ai.points = near.slice(0, 2).map(e => e.q);
  g.ai.wait = 0.9; g.ai.look = random(g.state) < 0.5 ? -1 : 1;
}
function toSearch(g: Game, pos: Vec2) { setMode(g, 'search'); searchFrom(g, pos); }
function pickPatrol(g: Game): Vec2 {
  const t = g.state.teacher;
  const picks: { i: number; v: number }[] = [];
  for (let i = 0; i < PATROL.length; i++) {
    const [r, x, z] = PATROL[i], w = roomWeight(g, r), d = dist(t.pos, { x, z });
    if (i !== g.ai.lastPatrol && w > 0 && d > 1.5) picks.push({ i, v: Math.pow(random(g.state), 1 / w) * (d > 18 ? 0.8 : 1) });
  }
  picks.sort((a, b) => b.v - a.v);
  const best = picks.find(({ i }) => g.world.teacher.path(t.pos, { x: PATROL[i][1], z: PATROL[i][2] }))?.i ?? -1;
  g.ai.lastPatrol = best;
  return best < 0 ? { ...t.pos } : { x: PATROL[best][1], z: PATROL[best][2] };
}
function lookAround(g: Game) { turn(g.state.teacher, g.state.teacher.yaw + g.ai.look, 1.5); g.state.teacher.speed = 0; }

function perceive(g: Game) {
  const s = g.state, t = s.teacher, ai = g.ai;
  if (t.mode === 'lesson' && s.player.hidden) return;
  if (s.tick % 6 === 0) {
    t.canSee = sees(g);
    const need = lit(g) ? T.teacher.recogniseLit : T.teacher.recognise;
    t.recog = Math.max(0, Math.min(1, t.recog + (t.canSee ? 0.1 / need : -0.2 / T.teacher.recognise)));
    if (t.canSee && (t.recog >= 1 || t.mode === 'emerging')) { // she is watching while she pulls free
      remember(g, s.player.pos, 'sight'); ai.sawAt = s.tick;
    }
  }
  if (t.recog >= 1 && t.canSee && !['chase', 'stunned', 'emerging'].includes(t.mode)) {
    // blame a recent clue for bringing her here, otherwise plain sight
    if (t.mode === 'patrol') ai.lead = 'sight';
    setMode(g, 'chase');
    if (s.tick - ai.spokeAt > 60 * 14) { ai.spokeAt = s.tick; const r = random(s); say(g, r < 0.45 ? 'valeSpot' : r < 0.75 ? 'valeAnger1' : 'valeAnger2', head(t.pos)); }
  }
}

export function stepTeacher(g: Game) {
  const s = g.state, t = s.teacher, ai = g.ai;
  if (t.mode === 'attendance' || t.mode === 'absent' || t.mode === 'defeated') { t.speed = 0; t.t += TICK; return; }
  t.t += TICK;
  if (t.immune > 0) t.immune = Math.max(0, t.immune - TICK);
  if (ai.reachCool > 0) ai.reachCool -= TICK;
  t.room = roomAt(t.pos) ?? t.room;
  if (s.grace > 0) { s.grace = Math.max(0, s.grace - TICK); if (t.mode !== 'emerging') { t.speed = 0; return; } }
  perceive(g);

  const chaseSpeed = s.broken.size >= 2 ? T.teacher.chaseFinal : T.teacher.chase;
  switch (t.mode) {
    case 'emerging':
      t.speed = 0;
      turn(t, Math.atan2(-(10 - t.pos.x), -(7 - t.pos.z)), 1.2);
      if (t.t >= ai.emerge) {
        if (ai.pendingLesson && s.player.hidden) { setMode(g, 'patrol'); startLesson(g); break; }
        ai.pendingLesson = false;
        if (!t.evidence) remember(g, { x: 12, z: 6 }, 'sight');
        setMode(g, 'chase');
      }
      break;
    case 'lesson': stepLesson(g); break;
    case 'chase': {
      const e = t.evidence;
      if (!e) { toSearch(g, t.pos); break; }
      if (t.canSee) { if (t.t > 2.5) ai.lead = 'sight'; if (dist(t.pos, e.pos) > 0.5) go(g, e.pos, chaseSpeed); else t.speed = 0; }
      else if (go(g, e.pos, chaseSpeed)) toSearch(g, e.pos);
      break;
    }
    case 'investigate': {
      const e = t.evidence;
      if (!e || go(g, e.pos, T.teacher.investigate)) toSearch(g, e?.pos ?? t.pos);
      break;
    }
    case 'search':
      if (ai.wait > 0) { ai.wait -= TICK; lookAround(g); if (ai.wait <= 0) ai.look = -ai.look; }
      else if (ai.points.length) { if (go(g, ai.points[0], T.teacher.investigate)) { ai.points.shift(); ai.wait = 1.4; } }
      else lookAround(g);
      if (t.t >= T.teacher.searchSeconds) {
        t.evidence = null;
        if (s.tick - ai.spokeAt > 60 * 20) { ai.spokeAt = s.tick; say(g, 'valeLost', head(t.pos)); }
        setMode(g, 'patrol');
      }
      break;
    case 'inspect': {
      const l = lockers[t.inspecting!];
      if (ai.handle === 0) { if (go(g, l.stand, chaseSpeed)) { ai.handle = TICK; emit(g, { type: 'lockerHandle', id: l.id }); } break; }
      t.speed = 0; turn(t, l.face + Math.PI, 8);
      ai.handle += TICK;
      if (ai.handle >= T.teacher.inspectSeconds) {
        if (s.player.hidden === l.id) { capture(g, CAPTURE.locker); return; }
        emit(g, { type: 'lockerEmpty', id: l.id });
        t.evidence = null; toSearch(g, l.stand);
      }
      break;
    }
    case 'stunned':
      t.speed = 0;
      if (t.t >= T.teacher.stunSeconds) {
        t.immune = T.teacher.stunImmunity;
        const e = t.evidence;
        if (e?.locker && s.player.hidden === e.locker) { setMode(g, 'inspect'); t.inspecting = e.locker; }
        else if (e) { e.locker = null; setMode(g, s.tick - ai.sawAt < 300 ? 'chase' : 'investigate'); } else toSearch(g, t.pos);
      }
      break;
    case 'patrol':
      if (ai.wait > 0) { ai.wait -= TICK; lookAround(g); break; }
      if (!ai.patrolTo) { ai.patrolTo = pickPatrol(g); ai.replan = 0; }
      if (go(g, ai.patrolTo!, T.teacher.patrol)) { setIdle(g); }
      break;
  }
  contact(g);
}
function setIdle(g: Game) { const ai = g.ai; ai.goal = null; g.state.teacher.path = []; ai.patrolTo = null; ai.wait = 1.2; ai.look = random(g.state) < 0.5 ? -1 : 1; }

/** Reach, then recheck distance and occlusion when the motion ends. A corner or a stun can save the player. */
function contact(g: Game) {
  const s = g.state, t = s.teacher, p = s.player;
  if (['stunned', 'emerging', 'defeated', 'inspect'].includes(t.mode) || !active(g)) { t.reach = 0; return; }
  const touching = () => !p.hidden && dist(t.pos, p.pos) <= T.teacher.captureRange
    && clear({ x: t.pos.x, y: 1, z: t.pos.z }, { x: p.pos.x, y: Math.min(1, p.eye), z: p.pos.z }, g.world.solids);
  if (t.reach > 0) {
    t.reach += TICK;
    turn(t, Math.atan2(-(p.pos.x - t.pos.x), -(p.pos.z - t.pos.z)), p.hidden ? 0 : 6);
    if (t.reach >= T.teacher.reachSeconds) {
      t.reach = 0;
      if (touching()) capture(g, causeOf(g)); else g.ai.reachCool = 0.35;
    }
  } else if (g.ai.reachCool <= 0 && touching()) {
    t.reach = TICK; emit(g, { type: 'reach' });
    remember(g, p.pos, 'sight');
    if (t.mode !== 'chase') setMode(g, 'chase');
  }
}
function causeOf(g: Game) {
  const t = g.state.teacher;
  return g.ai.lead === 'scan' ? CAPTURE.scan : g.ai.lead === 'sound' ? CAPTURE.noise : t.canSee ? CAPTURE.sight : CAPTURE.corner;
}
export function capture(g: Game, cause: string) {
  const s = g.state;
  s.phase = 'captured'; s.captureCause = cause; s.captureT = 0; s.captures++;
  if (!s.facts.has('lessonDone')) { s.openingFails++; if (s.openingFails >= 2) s.assist = true; }
  s.teacher.reach = 0;
  emit(g, { type: 'captured', cause });
}

export function stepScan(g: Game) {
  const s = g.state, c = s.scan, t = s.teacher;
  if (c.phase === 'off') return;
  c.t += TICK;
  if (c.phase === 'idle') {
    if (c.t < c.next || t.mode === 'chase' || t.mode === 'stunned' || t.reach > 0) return;
    s.scan = { phase: 'warning', t: 0, next: 0, clueSent: false };
    emit(g, { type: 'scan', phase: 'warning' }); say(g, 'scanSam');
  } else if (c.phase === 'warning' && c.t >= T.scan.warning) {
    c.phase = 'listen'; c.t = 0; emit(g, { type: 'scan', phase: 'listen' });
    if (s.decoy) { c.clueSent = true; hear(g, s.decoy.pos, Infinity, 'echo'); }
  } else if (c.phase === 'listen' && c.t >= T.scan.listen) {
    s.scan = { phase: 'idle', t: 0, next: T.scan.minGap + random(s) * (T.scan.maxGap - T.scan.minGap), clueSent: false };
    emit(g, { type: 'scan', phase: 'end' });
  }
}
