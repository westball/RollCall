/** Attendance, facts, checkpoints, scripted lines and the ending. Everything here is idempotent on facts. */
import { FRIEND_SEATS } from '../content/friends.ts';
import { LINES } from '../content/text.ts';
import { T, TICK } from '../content/tuning.ts';
import { friendWindows, P, servicePassage } from '../world/level.ts';
import { buildWorld } from '../world/nav.ts';
import { ANCHORS, FACTS, type AnchorId, type EventBody, type Fact, type IntroStep, type State, type Vec3 } from './types.ts';
import { lure, setMode } from '../actors/teacher.ts';
import { MAP_VERSION, type Checkpoint, type SaveData } from './save.ts';
import { goalFor, nudgeLine, watchProgress } from './goals.ts';
import type { Game } from './step.ts';

export function emit(g: Game, e: EventBody) { g.events.push({ ...e, seq: ++g.eventId, tick: g.state.tick }); }
export function say(g: Game, line: string, at?: Vec3) {
  if (!(line in LINES)) throw new Error(`Unknown line ${line}`);
  emit(g, { type: 'line', line, at });
}
export const head = (p: { x: number; z: number }, y = 1.7): Vec3 => ({ x: p.x, y, z: p.z });

/** One line for logs and screen readers; the card is built from goalFor(). */
export const objectiveFor = (s: State): string => goalFor(s).title;

/** Adds a fact once: opens doors, saves the matching checkpoint. Returns false when already held. */
export function addFact(g: Game, fact: Fact): boolean {
  const { facts } = g.state;
  if (facts.has(fact)) return false;
  facts.add(fact);
  if (fact === 'revealed' || fact === 'lessonDone' || fact === 'powered' || fact === 'lockBroken' || fact === 'defeated') {
    g.world = buildWorld(facts);
    g.ai.goal = null; g.state.teacher.path = [];
  }
  emit(g, { type: 'fact', fact });
  const cp: Record<Fact, Checkpoint> = { revealed: 'door', lessonDone: 'library', powered: 'av', hasEcho: 'science', caseOpen: 'science', hasPulse: 'science', lockBroken: 'gym', defeated: 'exit', escaped: 'complete' };
  checkpoint(g, cp[fact]);
  return true;
}
export function checkpoint(g: Game, name: Checkpoint) {
  const s = g.state;
  g.saved = { schema: 1, mapVersion: MAP_VERSION, checkpoint: name, facts: FACTS.filter(f => s.facts.has(f)), broken: ANCHORS.filter(a => s.broken.has(a)), seed: s.seed, elapsedTicks: s.tick, captures: s.captures };
  emit(g, { type: 'checkpoint', name });
}
export const latestSave = (g: Game): SaveData => ({ ...g.saved, elapsedTicks: g.state.tick, captures: g.state.captures });

const DURATION: Partial<Record<IntroStep, number>> = { taps: 3.4, kitHere: 3, juneHere: 3, samHere: 1.5, fourthRow: 2, imitation: 2.6, whisper: 2.8, shadow: 2.6, turn: 1.6, door: T.teacher.emergeSeconds };
const NEXT: Record<IntroStep, IntroStep> = { taps: 'kitHere', kitHere: 'juneHere', juneHere: 'yourTurn', yourTurn: 'samHere', samHere: 'fourthRow', fourthRow: 'imitation', imitation: 'whisper', whisper: 'shadow', shadow: 'turn', turn: 'door', door: 'done', done: 'done' };

function enterIntro(g: Game, step: IntroStep) {
  const s = g.state;
  s.intro = { step, t: step === 'shadow' ? -4 : 0 };
  emit(g, { type: 'introStep', step });
  const teacher = head(s.teacher.pos), kit = head(FRIEND_SEATS.kit, 1.1), june = head(FRIEND_SEATS.june, 1.1);
  if (step === 'taps') emit(g, { type: 'taps', at: kit });
  if (step === 'kitHere') say(g, 'valeKit', teacher);
  if (step === 'juneHere') say(g, 'valeJune', teacher);
  if (step === 'yourTurn') say(g, 'valeSam', teacher);
  if (step === 'samHere') say(g, 'samHere', head(s.player.pos, 1.2));
  if (step === 'imitation') say(g, 'imitation', teacher);
  if (step === 'whisper') say(g, 'juneShadow', june);
  if (step === 'door') reveal(g);
}
/** The door opens, the friends bolt, and the four-second head start begins. */
export function reveal(g: Game) {
  const s = g.state;
  s.phase = 'play';
  s.player.seated = false;
  setMode(g, 'emerging');
  say(g, 'kitRun', head(FRIEND_SEATS.kit));
  emit(g, { type: 'chairFall' });
  emit(g, { type: 'friendsRun' });
  addFact(g, 'revealed');
}
export function startIntro(g: Game) { enterIntro(g, 'taps'); }

export function stepIntro(g: Game, use: boolean) {
  const { intro, player, teacher } = g.state, was = intro.t;
  if (intro.step === 'done') return;
  intro.t += TICK;
  const crossed = (t: number) => was < t && intro.t >= t;
  if (intro.step === 'kitHere' && crossed(1.5)) say(g, 'kitHere', head(FRIEND_SEATS.kit, 1.1));
  if (intro.step === 'juneHere' && crossed(1.5)) say(g, 'juneHere', head(FRIEND_SEATS.june, 1.1));
  if (intro.step === 'yourTurn') { if (use && intro.t > 0.4) enterIntro(g, 'samHere'); return; }
  if (intro.step === 'shadow' && intro.t < 0) {
    // hold the transformation until the player looks at the board, four seconds at most
    const want = Math.atan2(-(teacher.pos.x - 0.6 - player.pos.x), -(0 - player.pos.z));
    if (Math.abs(angle(want - player.yaw)) < 0.6 && intro.t > -3.6) intro.t = 0;
    return;
  }
  if (intro.step === 'door' && crossed(3.4)) emit(g, { type: 'friendsSealed' });
  if (intro.t >= DURATION[intro.step]!) enterIntro(g, NEXT[intro.step]);
}
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Friends' brief returns. Session-only flags: harmless if they never replay after a restore. */
export function stepStory(g: Game) {
  const s = g.state, { said } = g.ai, p = s.player;
  const once = (k: string, when: boolean, f: () => void) => { if (when && !said.has(k)) { said.add(k); f(); } };
  const has = (f: Fact) => s.facts.has(f);
  const since = (k: string) => { if (!g.ai.stamps.has(k)) g.ai.stamps.set(k, s.tick); return (s.tick - g.ai.stamps.get(k)!) * TICK; };
  const vent = head(servicePassage, 1.5);
  once('juneLibrary', has('revealed') && !has('lessonDone') && since('revealed') > 3.2, () => say(g, 'juneLibrary', vent));
  if (has('powered') && !has('hasEcho')) {
    once('kitWindow', since('powered') > 2.2 && p.room === 'av', () => { emit(g, { type: 'friendWindow', who: 'kit' }); say(g, 'kitWindow', friendWindows.kit); });
    once('juneWindow', p.room === 'east' && p.pos.z > 15, () => { emit(g, { type: 'friendWindow', who: 'june' }); say(g, 'juneWindow', friendWindows.june); });
  }
  if (has('lockBroken') && !has('defeated')) once('kitGym', since('lockBroken') > 1.8, () => say(g, 'kitGym', vent));
  if (s.tick % 15 === 0) { // a friend speaks up when the player has been going nowhere for a while
    const stuck = watchProgress(g, 15 * TICK), line = stuck && nudgeLine(stuck, s);
    if (line) say(g, line, head(p.pos, 3));
  }
  if (has('defeated')) {
    const t = since('defeated');
    once('endTaps', t > 2.5, () => emit(g, { type: 'taps', at: { x: 21, y: 1.4, z: 42 } }));
    once('juneEnd', t > 6 || p.room === 'exit', () => say(g, 'juneEnd', { x: 21, y: 1.5, z: 43 }));
    if (p.room === 'exit' && p.pos.z >= P.escape.z - 0.6 && addFact(g, 'escaped')) s.phase = 'complete';
  }
}

export function breakAnchor(g: Game, id: AnchorId) {
  const s = g.state;
  if (s.broken.has(id)) return;
  s.broken.add(id);
  s.anchors[id].open = 0;
  emit(g, { type: 'anchorBreak', id });
  if (s.broken.size < 3) { checkpoint(g, 'gym'); lure(g, P[id], 'anchor'); return; }
  // same tick: every pursuit, scan and pending capture dies here, before contact is resolved
  Object.assign(s.teacher, { reach: 0, evidence: null, path: [], inspecting: null, canSee: false, recog: 0 });
  setMode(g, 'defeated');
  s.scan.phase = 'off'; s.decoy = null;
  addFact(g, 'defeated');
}
