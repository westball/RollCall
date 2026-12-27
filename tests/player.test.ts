import { describe, expect, it } from 'vitest';
import { createGame, neutralInput, promptFor, step } from '../src/game/step.ts';
import { of, place, run, save, yawTo } from './helpers.ts';

const far = { x: 5, z: 9.4 };
describe('player', () => {
  it('cannot walk during attendance and answers with one press', () => {
    const g = createGame(1);
    run(g, 900, { moveZ: 1 });
    expect(g.state.player.pos).toEqual({ x: 5, z: 6 });
    expect(g.state.intro.step).toBe('yourTurn');
    expect(promptFor(g)?.target).toBe('attendance');
    const log = run(g, 1500, () => ({ useEdge: true }), x => x.state.facts.has('revealed'));
    expect(of(log, 'line').map(e => e.line)).toEqual(['samHere', 'imitation', 'juneShadow', 'kitRun']);
    expect(g.state.player.seated).toBe(false);
  });
  it('holds the reveal up to four seconds for a player looking away', () => {
    const g = createGame(1);
    const until = (s: string) => run(g, 3000, { useEdge: true, yaw: Math.PI }, x => x.state.intro.step === s);
    until('shadow'); const a = g.state.tick; until('turn');
    expect((g.state.tick - a) / 60).toBeCloseTo(6.6, 0);
  });
  it('moves at the tuned speeds, diagonals included', () => {
    for (const [i, v] of [[{ moveZ: 1 }, 2.6], [{ moveZ: 1, moveX: 1 }, 2.6], [{ moveZ: 1, sprint: true }, 5]] as const) {
      const g = place(save('gym', 7), { x: 20, z: 32 }, 0.3, far), a = { ...g.state.player.pos };
      run(g, 60, i);
      expect(Math.hypot(g.state.player.pos.x - a.x, g.state.player.pos.z - a.z)).toBeCloseTo(v, 1);
    }
    const g = place(save('gym', 7), { x: 20, z: 32 }, 0, far);
    run(g, 1, { crouchEdge: true }); const z = g.state.player.pos.z; run(g, 60, { moveZ: 1, sprint: true });
    expect(z - g.state.player.pos.z).toBeCloseTo(1.35, 1);
    expect(g.state.player.eye).toBeCloseTo(0.95, 2);
  });
  it('sprints four seconds, then recharges in six after one', () => {
    const g = place(save('gym', 7), { x: 20, z: 27 }, 0, far);
    const spin = () => ({ moveZ: 1, sprint: true, yaw: g.state.player.yaw + 0.05 });
    let n = 0; run(g, 600, spin, x => { n++; return !x.state.player.sprinting; });
    expect(n / 60).toBeCloseTo(4, 0);
    run(g, 60 * 7 + 2); expect(g.state.player.stamina).toBe(1);
  });
  it('slides along walls instead of sticking or passing', () => {
    const g = place(save('library', 2), { x: 12.5, z: 17 }, -Math.PI * 0.75, far); // into the closed Science wall
    run(g, 180, { moveZ: 1, sprint: true });
    expect(g.state.player.pos.x).toBeLessThanOrEqual(14 - 0.05 - 0.3 + 1e-6);
    expect(g.state.player.pos.z).toBeGreaterThan(23.5);
  });
  it('enters and leaves a cabinet, with view limits and no movement inside', () => {
    const g = place(save('library', 2), { x: 18.5, z: 1.6 }, 0, far);
    expect(promptFor(g)).toEqual({ verb: 'Hide', target: 'lockerA' });
    run(g, 1, { useEdge: true });
    expect(g.state.player.hidden).toBe('lockerA');
    const at = { ...g.state.player.pos };
    run(g, 30, { moveZ: 1, yaw: 0, lightEdge: true, fireEdge: true });
    expect(g.state.player.pos).toEqual(at); expect(g.state.player.light).toBe(false);
    expect(Math.abs(Math.abs(g.state.player.yaw - Math.PI) - 35 * Math.PI / 180)).toBeLessThan(1e-6);
    run(g, 1, { useEdge: true });
    expect(g.state.player.pos).toEqual({ x: 18.5, z: 1.5 });
  });
  it('blocks use through walls and out of reach', () => {
    const g = place(save('library', 2), { x: 27.6, z: 4 }, yawTo({ x: 27.6, z: 4 }, { x: 34, z: 4 }), far);
    expect(promptFor(g)).toBeNull();
  });
  it('is deterministic', () => {
    const play = () => { const g = createGame(9); for (let k = 0; k < 4000; k++) step(g, { ...neutralInput(g.state), useEdge: k % 20 === 0, moveZ: 1, yaw: k * 0.003 }); return JSON.stringify([g.state.player.pos, g.state.teacher.pos, g.state.captures, g.eventId]); };
    expect(play()).toBe(play());
  });
});
