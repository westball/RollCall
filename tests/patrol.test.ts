import { expect, it } from 'vitest';
import { gameFromSave } from '../src/game/step.ts';
import { roomAt } from '../src/world/level.ts';
import { run, save } from './helpers.ts';

it.each([[save('library', 2), 3], [save('av', 3), 6], [save('gym', 7), 5]] as const)('ten minutes of patrol from %o never stalls or leaves the school', (s, rooms) => {
  const g = gameFromSave(s), seen = new Set<string>(); let still = 0, worst = 0;
  Object.assign(g.state.player, { hidden: 'lockerEast', pos: { x: 31.6, z: 16 } });
  run(g, 36000, {}, x => {
    const t = x.state.teacher, r = roomAt(t.pos); expect(r).not.toBeNull(); seen.add(r!);
    still = t.speed < 0.05 ? still + 1 : 0; worst = Math.max(worst, still); return false;
  });
  expect(seen.size).toBeGreaterThanOrEqual(rooms); expect(worst / 60).toBeLessThan(4); expect(g.state.phase).toBe('play');
});
