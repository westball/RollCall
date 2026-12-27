import { createGame, neutralInput, retry, skipIntro, step, type Game } from '../src/game/step.ts';
import { gameFromSave } from '../src/game/step.ts';
import { FACTS, type AnchorId, type EventBody, type GameEvent, type Input, type Vec2 } from '../src/game/types.ts';
import type { Checkpoint, SaveData } from '../src/game/save.ts';
import { createBot, type BotOptions } from './bot.ts';

export const save = (checkpoint: Checkpoint, facts: number, broken: AnchorId[] = [], seed = 104): SaveData =>
  ({ schema: 1, mapVersion: 1, checkpoint, facts: FACTS.slice(0, facts), broken, seed, elapsedTicks: 600, captures: 0 });
/** A placed game: restore grace removed, teacher parked where asked. Test set-up only. */
export function place(sv: SaveData, player: Vec2, yaw: number, teacher: Vec2, tYaw = 0): Game {
  const g = gameFromSave(sv);
  Object.assign(g.state, { grace: 0 });
  Object.assign(g.state.player, { pos: { ...player }, yaw });
  Object.assign(g.state.teacher, { pos: { ...teacher }, yaw: tYaw });
  if (g.state.teacher.mode !== 'defeated') g.state.teacher.mode = 'patrol';
  g.ai.wait = 1e9; // stand still until something happens
  g.state.scan.next = 1e9;
  return g;
}
export const yawTo = (a: Vec2, b: Vec2) => Math.atan2(-(b.x - a.x), -(b.z - a.z));
export function run(g: Game, ticks: number, input: Partial<Input> | ((g: Game) => Partial<Input>) = {}, until?: (g: Game) => boolean): GameEvent[] {
  const log: GameEvent[] = [];
  for (let k = 0; k < ticks; k++) {
    step(g, { ...neutralInput(g.state), ...(typeof input === 'function' ? input(g) : input) });
    log.push(...g.events);
    if (until?.(g)) break;
  }
  return log;
}
export const of = <K extends EventBody['type']>(log: GameEvent[], type: K) => log.filter(e => e.type === type) as Extract<GameEvent, { type: K }>[];

export interface RunResult { game: Game; log: GameEvent[]; captures: number; minutes: number; facts: Record<string, number>; causes: string[] }
export function playThrough(seed: number, opt: BotOptions & { skip?: boolean; maxMinutes?: number; noRetry?: boolean } = {}): RunResult {
  const g = createGame(seed), bot = createBot(opt), log: GameEvent[] = [], facts: Record<string, number> = {}, causes: string[] = [];
  if (opt.skip) skipIntro(g);
  for (let k = 0; k < 3600 * (opt.maxMinutes ?? 15) && g.state.phase !== 'complete'; k++) {
    step(g, bot(g));
    for (const e of g.events) { log.push(e); if (e.type === 'fact') facts[e.fact] = Math.round(g.state.tick / 60); if (e.type === 'captured') causes.push(`${Math.round(g.state.tick / 60)}s ${g.state.player.room}: ${e.cause}`); }
    if (g.state.phase === 'captured') retry(g);
  }
  return { game: g, log, captures: g.state.captures, minutes: g.state.tick / 3600, facts, causes };
}
