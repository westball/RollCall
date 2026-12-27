import { describe, expect, it } from 'vitest';
import { clearSight, promptFor, retry } from '../src/game/step.ts';
import { sees } from '../src/actors/teacher.ts';
import { CAPTURE } from '../src/content/text.ts';
import { of, place, run, save, yawTo } from './helpers.ts';

const W = Math.PI / 2, E = -W, S = Math.PI;
describe('sight', () => {
  it('needs 0.35 s of clear view, less for a flashlight in her face, and stillness does not help', () => {
    const time = (light: boolean) => {
      const g = place(save('library', 2), { x: 12, z: 20 }, 0, { x: 12, z: 10 }, S);
      g.state.player.light = light; g.state.player.pitch = -0.02;
      let n = 0; run(g, 120, {}, x => { n++; return x.state.teacher.mode === 'chase'; });
      return n / 60;
    };
    expect(time(false)).toBeGreaterThan(0.29); expect(time(false)).toBeLessThan(0.5);
    expect(time(true)).toBeLessThan(0.25);
  });
  it('respects the cone and range', () => {
    const g = place(save('library', 2), { x: 12, z: 20 }, 0, { x: 12, z: 10 }, 0);
    expect(sees(g)).toBe(false);
    g.state.teacher.yaw = S + 0.8; expect(sees(g)).toBe(true);
    g.state.teacher.yaw = S + 0.95; expect(sees(g)).toBe(false);
    Object.assign(g.state.teacher, { yaw: S, pos: { x: 12, z: 3 } }); expect(sees(g)).toBe(false);
  });
  it('tall shelves hide head and torso', () => {
    const g = place(save('library', 2), { x: 18, z: 3.5 }, 0, { x: 15, z: 3.5 }, E);
    expect(sees(g)).toBe(false);
  });
  it('a low counter protects only a crouched player with both rays blocked', () => {
    const g = place(save('science', 6), { x: 21, z: 19.5 }, 0, { x: 21, z: 14.5 + 2 }, S);
    g.state.teacher.pos = { x: 25, z: 16.2 }; g.state.teacher.yaw = yawTo(g.state.teacher.pos, g.state.player.pos);
    expect(sees(g)).toBe(true);
    run(g, 1, { crouchEdge: true }); g.state.teacher.mode = 'stunned'; run(g, 50); g.state.teacher.mode = 'patrol';
    g.state.player.pos = { x: 21, z: 19.35 };
    expect(sees(g)).toBe(false);
  });
  it('a closed door blocks sight and an open one does not', () => {
    const a = { x: 12, y: 1.6, z: 19 }, b = { x: 16, y: 1.6, z: 19 };
    expect(clearSight(place(save('science', 6), a, 0, b), a, b)).toBe(false);
    expect(clearSight(place(save('gym', 7), a, 0, b), a, b)).toBe(true);
  });
});
describe('hearing', () => {
  const steps = (player: { x: number; z: number }, teacher: { x: number; z: number }, i: object, facts = 2, cp: 'library' | 'science' = 'library') => {
    const g = place(save(cp, facts), player, 0, teacher, 0);
    run(g, 45, () => ({ moveX: 1, ...i }));
    return g.state.teacher.mode;
  };
  it('hears a walk at 4 m but not at 7, and a sprint at 9', () => {
    expect(steps({ x: 11, z: 20 }, { x: 12, z: 16 }, {})).toBe('investigate');
    expect(steps({ x: 11, z: 21 }, { x: 12, z: 13 }, {})).toBe('patrol');
    expect(steps({ x: 11, z: 21 }, { x: 12, z: 13 }, { sprint: true })).toBe('investigate');
  });
  it('sealed walls make her walk the long way: a sprint 3 m away through a wall is silent', () => {
    expect(steps({ x: 15, z: 20 }, { x: 12, z: 20 }, { sprint: true }, 6, 'science')).toBe('patrol');
  });
  it('goes to the noise, searches eight seconds, returns to patrol', () => {
    const g = place(save('library', 2), { x: 11, z: 20 }, 0, { x: 12, z: 14 }, 0);
    run(g, 45, { moveX: 1, sprint: true });
    const at = { ...g.state.teacher.evidence!.pos };
    g.state.player.pos = { x: 18.5, z: 1.5 };
    let log = run(g, 900, {}, x => x.state.teacher.mode === 'search');
    expect(Math.hypot(g.state.teacher.pos.x - at.x, g.state.teacher.pos.z - at.z)).toBeLessThan(0.6);
    let n = 0; run(g, 900, {}, x => { n++; return x.state.teacher.mode === 'patrol'; });
    expect(n / 60).toBeCloseTo(8, 0); expect(log).toBeTruthy();
  });
});
describe('memory', () => {
  it('goes to the last seen point and cannot follow a reversal behind a wall', () => {
    const g = place(save('library', 2), { x: 15.2, z: 3 }, 0, { x: 11, z: 3 }, E);
    run(g, 60, {}, x => x.state.teacher.mode === 'chase');
    const seen = { ...g.state.player.pos };
    g.state.player.pos = { x: 23, z: 1 }; g.state.player.room = 'library'; // rounded the shelf, silent and unseen
    run(g, 400, {}, x => x.state.teacher.mode === 'search');
    expect(g.state.teacher.mode).toBe('search');
    expect(Math.hypot(g.state.teacher.pos.x - seen.x, g.state.teacher.pos.z - seen.z)).toBeLessThan(1.2);
  });
});
describe('lockers', () => {
  const setup = (tz: number) => { const g = place(save('av', 3), { x: 11.1, z: 16 }, W, { x: 12, z: tz }, tz > 16 ? 0 : S); return g; };
  it('a witnessed entry is inspected: handle for 1.5 s, then caught', () => {
    const g = setup(9);
    const log = run(g, 600, () => ({ useEdge: g.state.player.hidden === null }), x => x.state.phase === 'captured');
    expect(of(log, 'locker')[0]).toMatchObject({ id: 'lockerWest', witnessed: true });
    const h = of(log, 'lockerHandle')[0], c = of(log, 'captured')[0];
    expect((c.tick - h.tick) / 60).toBeCloseTo(1.5, 1);
    expect(c.cause).toBe(CAPTURE.locker);
  });
  it('slipping out before she arrives leaves an empty cabinet', () => {
    const g = place(save('av', 3), { x: 11.1, z: 16 }, W, { x: 12, z: 2 }, S);
    run(g, 1, { useEdge: true }); expect(g.state.teacher.mode).toBe('inspect');
    run(g, 1, { useEdge: true }); expect(g.state.player.hidden).toBeNull();
    g.state.player.pos = { x: 20, z: 13.5 };
    const log = run(g, 900, {}, x => x.state.teacher.mode === 'search');
    expect(of(log, 'lockerEmpty').length).toBe(1); expect(g.state.phase).toBe('play');
  });
  it('an unwitnessed entry is only a latch click, and she never opens the door', () => {
    const g = setup(9); g.state.teacher.yaw = 0; g.state.teacher.pos = { x: 12, z: 13.6 };
    const log = run(g, 1, { useEdge: true });
    expect(of(log, 'locker')[0].witnessed).toBe(false);
    expect(g.state.teacher.mode).toBe('investigate');
    g.ai.wait = 0; const rest = run(g, 60 * 60);
    expect(of(rest, 'lockerHandle').length).toBe(0); expect(g.state.phase).toBe('play');
  });
  it('will not open into her', () => {
    const g = setup(9); g.state.teacher.yaw = 0; run(g, 1, { useEdge: true });
    g.state.teacher.pos = { x: 11.2, z: 16.2 };
    expect(promptFor(g)?.target).toBe('blocked');
  });
});
describe('capture', () => {
  it('reaches for 0.55 s, then a corner can still save you', () => {
    const g = place(save('library', 2), { x: 12, z: 12 }, 0, { x: 12, z: 11 }, S);
    const log = run(g, 200, {}, x => x.state.phase === 'captured');
    expect((of(log, 'captured')[0].tick - of(log, 'reach')[0].tick) / 60).toBeCloseTo(0.55, 1);
    const h = place(save('library', 2), { x: 12, z: 12 }, 0, { x: 12, z: 11 }, S);
    run(h, 20, {}, x => x.state.teacher.reach > 0.3);
    h.state.player.pos = { x: 15, z: 9.5 }; run(h, 20);
    expect(h.state.phase).toBe('play');
  });
  it('cannot grab through a low counter gap or wall', () => {
    const g = place(save('science', 6), { x: 14.4, z: 21 }, 0, { x: 13.6, z: 21 }, E);
    run(g, 120); expect(g.state.phase).toBe('play');
  });
  it('waits for retry, and two failed openings turn on the assist', () => {
    const g = place(save('door', 1), { x: 12, z: 7 }, 0, { x: 12, z: 8 }, 0);
    for (let k = 0; k < 2; k++) {
      Object.assign(g.state.teacher, { mode: 'chase', pos: { x: g.state.player.pos.x, z: g.state.player.pos.z + 1 }, yaw: 0 });
      run(g, 120, {}, x => x.state.phase === 'captured'); expect(g.state.phase).toBe('captured');
      const t = g.state.tick; run(g, 60, { moveZ: 1 }); expect(g.state.tick).toBe(t);
      retry(g); expect(g.state.phase).toBe('play'); expect(g.state.captures).toBe(k + 1);
    }
    expect(g.state.assist).toBe(true); expect(g.ai.emerge).toBe(6);
  });
});
