import { describe, expect, it } from 'vitest';
import { LINES, GOALS } from '../src/content/text.ts';
import { aimFor, createGame, currentGoal, gameFromSave, goalFor, neutralInput, step } from '../src/game/step.ts';
import { nudgeLine, routeTo, standFor, STALL } from '../src/game/goals.ts';
import { FACTS, type State, type Vec3 } from '../src/game/types.ts';
import { anchorPos, lockers, roomAt, T3 } from '../src/world/level.ts';
import { project } from '../src/ui/goalcard.ts';
import { mapSvg } from '../src/ui/map.ts';
import { of, place as put, playThrough, run, save, yawTo } from './helpers.ts';
import type { Game } from '../src/game/step.ts';

const place: typeof put = (...a) => { const g = put(...a); g.state.player.room = roomAt(g.state.player.pos) ?? g.state.player.room; return g; };
const far = { x: 5, z: 9.4 };
const active = (s: State) => goalFor(s).steps.find(x => x.active)?.text ?? '';
const STAGES = [save('door', 1), save('library', 2), save('av', 3), save('science', 4), save('science', 5), save('science', 6), save('gym', 7), save('gym', 7, ['anchorB']), save('gym', 7, ['anchorB', 'anchorC']), save('exit', 8, ['anchorA', 'anchorB', 'anchorC'])];
const aim = (g: Game, p: Vec3) => { const q = g.state.player; q.yaw = yawTo(q.pos, p); q.pitch = Math.atan2(p.y - q.eye, Math.hypot(p.x - q.pos.x, p.z - q.pos.z)); };

describe('goals', () => {
  it('every stage has a title, short steps, exactly one live step and a reachable target', () => {
    for (const sv of STAGES) {
      const g = gameFromSave(sv), goal = goalFor(g.state), t = goal.target!;
      expect(goal.title).toBe(GOALS[FACTS[sv.facts.length - 1]].title);
      expect(goal.steps.length).toBeGreaterThan(0); expect(goal.steps.length).toBeLessThan(4);
      expect(goal.steps.filter(x => x.active)).toHaveLength(1);
      for (const x of goal.steps) { expect(x.text.length).toBeLessThan(62); expect(x.text).not.toMatch(/[\u2014{}]/); }
      const stand = standFor(t);
      expect(roomAt(stand)).toBe(t.room);
      expect(g.world.player.path(g.state.player.pos, stand), t.id).not.toBeNull();
      expect(goal.next).not.toBeNull(); expect(goal.route.length).toBeGreaterThan(0);
      const seen = mapSvg(g.state, goal); expect(seen).toContain('class="star"'); expect(seen).toContain('class="way"');
    }
  });
  it('attendance walks through waiting, answering and looking', () => {
    const g = createGame(1); expect(active(g.state)).toMatch(/Wait/);
    g.state.intro.step = 'yourTurn'; expect(active(g.state)).toMatch(/Press E/);
    g.state.intro.step = 'whisper'; expect(active(g.state)).toMatch(/shadow/);
  });
  it('hiding: library, break sight, locker, stay still', () => {
    const g = place(save('door', 1), { x: 5, z: 6 }, 0, far), s = g.state;
    expect(goalFor(s).next!.id).toBe('door:class104-west'); expect(active(s)).toMatch(/Run to the library/);
    s.player.pos = { x: 8.6, z: 6.4 }; expect(goalFor(s).next!.id).toBe('door:west-library'); // on the threshold, look past it
    s.player.pos = { x: 15, z: 3 }; s.player.room = 'library'; s.teacher.canSee = true; expect(active(s)).toMatch(/bookcase/);
    s.teacher.canSee = false; expect(active(s)).toMatch(/green locker/); expect(goalFor(s).target!.kind).toBe('hide');
    s.player.hidden = 'lockerA'; expect(active(s)).toMatch(/Stay still/);
    s.teacher.lesson = 'leave'; expect(active(s)).toMatch(/two taps/);
  });
  it('a witnessed locker says get out while there is still time', () => {
    const g = place(save('av', 3), lockers.lockerWest.inside, 0, { x: 12, z: 8 }), s = g.state;
    s.player.hidden = 'lockerWest'; s.teacher.mode = 'inspect'; s.teacher.inspecting = 'lockerWest';
    expect(goalFor(s).alert).toMatch(/Press E and run/); expect(goalFor(s).steps.some(x => x.active)).toBe(false);
  });
  it('a chase shows survival advice and a cabinet, and keeps the goal', () => {
    const g = place(save('av', 3), { x: 26, z: 5 }, 0, { x: 16, z: 8 }), s = g.state, before = goalFor(s); s.teacher.mode = 'chase';
    const now = goalFor(s); expect(now.title).toBe(before.title); expect(now.target).toEqual(before.target); expect(now.alert).toMatch(/hide/); expect(now.refuge!.kind).toBe('hide');
    const h = place(save('gym', 7), { x: 20, z: 32 }, 0, { x: 14, z: 38 }); h.state.teacher.mode = 'chase';
    expect(goalFor(h.state).alert).toMatch(/Pulse Driver/); h.state.player.pulseCharges = 0; expect(goalFor(h.state).alert).toMatch(/bleachers/);
  });
  it('rings: Echo then Pulse, live timer, count, nearest ring with a preference for the current one', () => {
    const g = place(save('gym', 7), { x: 21, z: 29 }, 0, far), s = g.state;
    expect(goalFor(s)).toMatchObject({ device: 'echo', progress: { n: 0, of: 3 }, target: { id: 'anchorB' } }); expect(active(s)).toMatch(/Echo Caster/);
    s.anchors.anchorC.open = 5.2; expect(goalFor(s)).toMatchObject({ device: 'pulse', target: { id: 'anchorC' }, tip: 'Ring open for 6 s' }); expect(active(s)).toMatch(/orange core/);
    s.player.pulseCharges = 0; expect(goalFor(s).tip).toMatch(/Pulse Driver ready in/); s.anchors.anchorC.open = 0;
    s.player.pos = { x: 15.5, z: 27 }; const plain = goalFor(s).target!.id, kept = goalFor(s, { keep: plain === 'anchorA' ? 'anchorB' : 'anchorA' }).target!.id; expect(kept).not.toBe(plain);
    s.broken.add('anchorB'); expect(goalFor(s).progress!.n).toBe(1); expect(goalFor(s).target!.id).not.toBe('anchorB');
  });
  it('wrong weapon in hand becomes a step', () => {
    const g = place(save('science', 6), { x: 17, z: 19.6 }, 0, far); g.state.player.weapon = 'echo'; expect(active(g.state)).toMatch(/Pulse Driver \(2\)/);
    g.state.player.weapon = 'pulse'; expect(active(g.state)).toMatch(/Shoot the lock/); expect(goalFor(g.state, { drag: true }).steps.at(-1)!.text).toMatch(/Space/);
  });
  it('the advice never depends on where she is while she is out of sight', () => {
    for (const sv of STAGES) { const g = gameFromSave(sv); g.state.teacher.mode = 'patrol'; const a = goalFor(g.state); g.state.teacher.pos = { x: 12, z: 22 }; expect(goalFor(g.state)).toEqual(a); }
  });
});
describe('routes', () => {
  it('goes room by room through open doors only', () => {
    const f = new Set(FACTS.slice(0, 3));
    expect(routeTo({ x: 33, z: 5 }, 'av', { x: 19, z: 16 }, 'science', f)!.doors.map(o => `${o.a}-${o.b}`)).toEqual(['av-east', 'east-science']);
    expect(routeTo({ x: 5, z: 6 }, 'class104', { x: 21, z: 30 }, 'gym', f)).toBeNull();
    expect(routeTo({ x: 5, z: 6 }, 'class104', { x: 6, z: 6 }, 'class104', new Set())!.length).toBe(1);
  });
});
describe('crosshair advice', () => {
  it('names the device that works, and what is missing', () => {
    const g = place(save('gym', 7), { x: 21, z: 29 }, 0, far), s = g.state; aim(g, anchorPos.anchorB);
    s.player.weapon = 'pulse'; expect(aimFor(g)).toMatchObject({ device: 'echo', ready: false, text: 'Echo Caster first: press 1' });
    s.player.weapon = 'echo'; expect(aimFor(g)!.ready).toBe(true); s.player.echoCooldown = 2.2; expect(aimFor(g)!.text).toBe('Echo ready in 3 s');
    s.anchors.anchorB.open = 4.5; expect(aimFor(g)!.text).toBe('Now Pulse: press 2, 5 s'); s.player.weapon = 'pulse'; expect(aimFor(g)).toMatchObject({ ready: true, text: 'Now Pulse: click, 5 s' });
    aim(g, { x: 28, y: 1.5, z: 26 }); expect(aimFor(g)).toBeNull();
    const l = place(save('science', 6), { x: 17, z: 19 }, 0, far); aim(l, T3.lock); l.state.player.weapon = 'echo'; expect(aimFor(l)!.device).toBe('pulse');
    const r = place(save('science', 4), { x: 23, z: 17.6 }, 0, far); aim(r, T3.receiver); expect(aimFor(r)).toMatchObject({ device: 'echo', ready: true });
  });
});
describe('being stuck', () => {
  it('arrows after 12 s, a friend after 45 s, nothing while hidden, reset by progress', () => {
    const g = place(save('av', 3), { x: 33, z: 6 }, 0, far); run(g, 60 * 11); expect(currentGoal(g).trail).toHaveLength(0);
    run(g, 60 * 2); const c = currentGoal(g); expect(c.stalled).toBeGreaterThanOrEqual(STALL.arrows); expect(c.trail.length).toBeGreaterThan(2);
    expect(currentGoal(g).trail).toBe(c.trail); // arrows stay put
    const log = run(g, 60 * 40); expect(of(log, 'line').map(e => e.line)).toContain('nudgeScience');
    g.state.player.pos = { x: 30, z: 11 }; run(g, 30); expect(currentGoal(g).stalled).toBeLessThan(1);
    const h = place(save('av', 3), lockers.lockerWest.inside, 0, far); h.state.player.hidden = 'lockerWest'; run(h, 60 * 50); expect(h.track.idle).toBe(0);
  });
  it('every nudge exists and has no clip to miss', () => {
    for (const sv of STAGES) { const g = gameFromSave(sv), line = nudgeLine(goalFor(g.state), g.state); expect(line && LINES[line], sv.checkpoint).toBeTruthy(); }
  });
  it('watching the player changes nothing she does', () => { // same run as before the advice existed: the random stream is untouched
    const a = playThrough(3), g = createGame(3); step(g, neutralInput(g.state)); expect(a.game.state.phase).toBe('complete'); expect(of(a.log, 'line').filter(e => e.line.startsWith('nudge'))).toHaveLength(0);
  });
});
describe('marker projection', () => {
  const eye = { x: 0, y: 1.5, z: 0, yaw: 0, pitch: 0, fov: 72 };
  it('centres what is ahead and points at what is not', () => {
    expect(project({ x: 0, y: 1.5, z: -5 }, eye, 16 / 9)).toMatchObject({ on: true, x: 0.5, y: 0.5 });
    const r = project({ x: 5, y: 1.5, z: -0.1 }, eye, 16 / 9); expect(r.on).toBe(false); expect(r.dir).toBeCloseTo(Math.PI / 2, 0); expect(r.x).toBeGreaterThan(0.8);
    const b = project({ x: 0.5, y: 1.5, z: 6 }, eye, 16 / 9); expect(b.on).toBe(false); expect(b.x).toBeCloseTo(0.92); expect(b.dir).toBeGreaterThan(0);
    const t = project({ x: -5, y: 1.5, z: 0 }, { ...eye, yaw: Math.PI / 2 }, 16 / 9); expect(t.on).toBe(true); expect(t.x).toBeCloseTo(0.5);
  });
});
