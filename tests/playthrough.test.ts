import { describe, expect, it } from 'vitest';
import { createGame, retry, step, neutralInput } from '../src/game/step.ts';
import { ANCHORS, FACTS } from '../src/game/types.ts';
import { validateSave } from '../src/game/save.ts';
import { createBot } from './bot.ts';
import { of, playThrough } from './helpers.ts';

describe('whole game through inputs only', () => {
  it.each([[1, ['anchorA', 'anchorB', 'anchorC']], [7, ['anchorC', 'anchorA', 'anchorB']], [12, ['anchorB', 'anchorC', 'anchorA']], [104, ['anchorC', 'anchorB', 'anchorA']]] as const)('seed %i, order %j', (seed, anchors) => {
    const r = playThrough(seed, { anchors: [...anchors] });
    expect(r.game.state.phase).toBe('complete');
    expect(of(r.log, 'fact').map(e => e.fact)).toEqual([...FACTS]);
    expect(of(r.log, 'anchorBreak').map(e => e.id)).toEqual([...anchors]);
    expect(r.game.saved.checkpoint).toBe('complete'); expect(validateSave(r.game.saved).ok).toBe(true);
    expect(ANCHORS.every(a => r.game.state.broken.has(a))).toBe(true);
  });
  it('first hide: she walks past, fixes the book, calls, leaves, and never opens the door', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const g = createGame(seed), bot = createBot(), log = [];
      for (let k = 0; k < 7200 && !g.state.facts.has('lessonDone'); k++) { step(g, bot(g)); log.push(...g.events); }
      expect(g.state.facts.has('lessonDone')).toBe(true); expect(g.state.captures).toBe(0);
      for (const t of ['bookFixed', 'bell', 'noteOut'] as const) expect(of(log, t)).toHaveLength(1);
      expect(g.state.tick / 60).toBeLessThan(90);
    }
  });
  it('standing still at the door is caught, then a retry finishes the game', () => {
    const g = createGame(5), bot = createBot(); let idle = true;
    for (let k = 0; k < 3600 * 15 && g.state.phase !== 'complete'; k++) {
      step(g, idle && g.state.phase === 'play' ? neutralInput(g.state) : bot(g));
      if (g.state.phase === 'captured') { if (idle) expect(g.state.facts.size).toBe(1); idle = false; retry(g); expect(g.state.intro.step).toBe('done'); }
    }
    expect(g.state.captures).toBeGreaterThan(0); expect(g.state.phase).toBe('complete');
  });
});
