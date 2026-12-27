/** step(game, input) owns every gameplay change. View, audio and UI only read state and events. */
import { T, TICK } from '../content/tuning.ts';
import { P, T3 } from '../world/level.ts';
import { buildWorld, type World } from '../world/nav.ts';
import { clear } from '../world/rays.ts';
import { newAi, stepScan, stepTeacher, type Ai } from '../actors/teacher.ts';
import { movePlayer, usePrompt } from '../actors/player.ts';
import { fire, stepWeapons } from '../actors/weapons.ts';
import { emit, latestSave, reveal, startIntro, stepIntro, stepStory } from './story.ts';
import { newTrack, type Track } from './goals.ts';
import { MAP_VERSION, type Checkpoint, type SaveData } from './save.ts';
import type { GameEvent, Input, RoomId, State, Vec2, Vec3 } from './types.ts';

export { objectiveFor, latestSave } from './story.ts';
export { aimFor, currentGoal, goalFor } from './goals.ts';
export { promptFor } from '../actors/player.ts';
export type { World } from '../world/nav.ts';

export interface Game {
  state: State; events: GameEvent[]; world: World;
  ai: Ai; saved: SaveData; eventId: number;
  /** Watches for a stuck player. Only advice reads it. */
  track: Track;
  /** Work to run at the start of the next tick, so its events are seen by readers. */
  pending: ((g: Game) => void)[];
}

function freshState(seed: number): State {
  return {
    tick: 0, seed, rng: seed | 0, phase: 'intro', intro: { step: 'taps', t: 0 }, facts: new Set(), broken: new Set(),
    captures: 0, captureCause: '', captureT: 0, openingFails: 0, assist: false, grace: 0,
    player: {
      pos: { ...P.sam }, yaw: 0, pitch: 0, eye: T.player.seatedEye, seated: true, crouched: false, speed: 0, stamina: 1, staminaWait: 0, sprinting: false,
      light: false, hidden: null, hiddenT: 0, strideAcc: 0, room: 'class104', visited: new Set<RoomId>(['class104']),
      weapon: null, echoCooldown: 0, pulseCharges: 0, pulseRecharge: 0, pulseGap: 0
    },
    teacher: {
      pos: { ...P.teacher }, yaw: 0, speed: 0, mode: 'attendance', t: 0, travelled: 0, recog: 0, evidence: null, path: [], reach: 0, immune: 0,
      inspecting: null, room: 'class104', canSee: false, lesson: null, lessonT: 0
    },
    scan: { phase: 'off', t: 0, next: 0, clueSent: false }, decoy: null,
    anchors: { anchorA: { open: 0 }, anchorB: { open: 0 }, anchorC: { open: 0 } }
  };
}
const startSave = (seed: number): SaveData => ({ schema: 1, mapVersion: MAP_VERSION, checkpoint: 'door', facts: ['revealed'], broken: [], seed, elapsedTicks: 0, captures: 0 });

export function createGame(seed: number): Game {
  const state = freshState(seed >>> 0);
  return { state, events: [], world: buildWorld(state.facts), ai: newAi(), saved: startSave(state.seed), eventId: 0, track: newTrack(), pending: [startIntro] };
}

const face = (a: Vec2, b: Vec2) => Math.atan2(-(b.x - a.x), -(b.z - a.z));
const RESTORE: Record<Checkpoint, { at: Vec2; look: Vec2; teacher: Vec2 }> = {
  door: { at: P.retryDoor, look: { x: 10, z: 7 }, teacher: P.teacher },
  library: { at: { x: 18.5, z: 2.5 }, look: { x: 28, z: 2.5 }, teacher: { x: 12, z: 16 } },
  av: { at: { x: 33, z: 5 }, look: { x: 30, z: 10 }, teacher: { x: 12, z: 12 } },
  science: { at: { x: 20, z: 16.6 }, look: T3.receiver, teacher: { x: 18.8, z: 8 } },
  gym: { at: { x: 29.5, z: 22 }, look: { x: 29.5, z: 30 }, teacher: { x: 12, z: 22 } },
  exit: { at: { x: 21, z: 38.5 }, look: { x: 21, z: 44 }, teacher: { x: 21, z: 30 } },
  complete: { at: { x: 21, z: 42 }, look: { x: 21, z: 44 }, teacher: { x: 21, z: 30 } }
};

export function gameFromSave(save: SaveData, eventId = 0): Game {
  const s = freshState(save.seed), r = RESTORE[save.checkpoint];
  // carry time into the random stream so a retry is not a replay of the same patrol
  Object.assign(s, { tick: save.elapsedTicks, rng: (save.seed + save.elapsedTicks * 31 + save.captures * 977) | 0, captures: save.captures, facts: new Set(save.facts), broken: new Set(save.broken) });
  s.phase = save.checkpoint === 'complete' ? 'complete' : 'play';
  s.intro = { step: 'done', t: 0 };
  const has = s.facts.has.bind(s.facts), p = s.player;
  Object.assign(p, { pos: { ...r.at }, yaw: face(r.at, r.look), eye: T.player.eye, seated: false, weapon: has('hasPulse') ? 'pulse' : has('hasEcho') ? 'echo' : null, pulseCharges: has('hasPulse') ? T.pulse.charges : 0 });
  const rooms: RoomId[] = ['class104', 'west', 'library'];
  if (has('powered')) rooms.push('av');
  if (has('hasEcho')) rooms.push('east', 'science');
  if (has('defeated')) rooms.push('gym');
  p.visited = new Set(rooms);
  p.room = ({ door: 'class104', library: 'library', av: 'av', science: 'science', gym: 'east', exit: 'gym', complete: 'exit' } as const)[save.checkpoint];
  p.visited.add(p.room);
  Object.assign(s.teacher, { pos: { ...r.teacher }, yaw: face(r.teacher, r.at), mode: has('defeated') ? 'defeated' : save.checkpoint === 'door' ? 'emerging' : 'patrol', t: has('defeated') ? 60 : 0 });
  if (save.checkpoint === 'av' || save.checkpoint === 'science' || save.checkpoint === 'gym') s.scan = { phase: 'idle', t: 0, next: save.checkpoint === 'av' ? T.scan.first : T.scan.minGap, clueSent: false };
  if (save.checkpoint !== 'door') s.grace = T.restoreGrace;
  const g: Game = { state: s, events: [], world: buildWorld(s.facts), ai: newAi(), saved: { ...save, facts: [...save.facts], broken: [...save.broken] }, eventId, track: newTrack(), pending: [x => emit(x, { type: 'restored' })] };
  if (save.checkpoint !== 'door' && save.checkpoint !== 'av') { g.ai.said.add('kitWindow').add('juneWindow'); }
  if (save.broken.length) g.ai.said.add('kitGym');
  return g;
}

/** Starts at the open door with the same head start as a fresh reveal. */
export function skipIntro(g: Game) {
  if (g.state.phase !== 'intro') return;
  const s = g.state, r = RESTORE.door;
  Object.assign(s.player, { pos: { ...r.at }, yaw: face(r.at, r.look), pitch: 0, eye: T.player.eye });
  s.intro = { step: 'door', t: 0 };
  g.pending = [x => { emit(x, { type: 'introStep', step: 'door' }); reveal(x); }];
}

/** Rebuilds from the last checkpoint; captures and play time carry forward. */
export function retry(g: Game) {
  const n = gameFromSave(latestSave(g), g.eventId), { openingFails, assist } = g.state;
  Object.assign(n.state, { openingFails, assist });
  if (assist && !n.state.facts.has('lessonDone')) n.ai.emerge = T.teacher.emergeSeconds + 2;
  for (const k of g.ai.said) n.ai.said.add(k);
  n.ai.said.delete('juneLibrary'); // the opening advice is worth repeating
  for (const r of g.state.player.visited) n.state.player.visited.add(r);
  Object.assign(g, n);
}

export const neutralInput = (s: State): Input => ({ moveX: 0, moveZ: 0, yaw: s.player.yaw, pitch: s.player.pitch, sprint: false, crouchEdge: false, useEdge: false, fireEdge: false, lightEdge: false, select: null });
export const clearSight = (g: Game, a: Vec3, b: Vec3) => clear(a, b, g.world.solids);

/** One 1/60 s tick. After it, copy state.player.yaw/pitch back into the caller's look angles: lockers and restores turn the player. */
export function step(g: Game, input: Input): void {
  g.events = [];
  const s = g.state;
  for (const f of g.pending.splice(0)) f(g);
  if (s.phase === 'captured') { s.captureT += TICK; return; }
  if (s.phase === 'complete') return;
  s.tick++;
  const intro = s.phase === 'intro';
  movePlayer(g, input);
  stepIntro(g, input.useEdge);
  if (intro) { s.teacher.t += TICK; return; }
  if (input.useEdge) usePrompt(g);
  // weapons settle stuns and the final break before anything can finish a capture
  stepWeapons(g);
  if (input.fireEdge && !s.player.hidden) fire(g);
  stepStory(g);
  if (s.phase !== 'play') return;
  stepScan(g);
  stepTeacher(g);
}
