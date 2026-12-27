import { describe, expect, it } from 'vitest';
import { step, neutralInput } from '../src/game/step.ts';
import { anchorPos, T3 } from '../src/world/level.ts';
import type { AnchorId, Vec3 } from '../src/game/types.ts';
import type { Game } from '../src/game/step.ts';
import { of, place, run, save, yawTo } from './helpers.ts';

const far = { x: 5, z: 9.4 };
const aim = (g: Game, p: Vec3) => { const q = g.state.player; return { yaw: yawTo(q.pos, p), pitch: Math.atan2(p.y - q.eye, Math.hypot(p.x - q.pos.x, p.z - q.pos.z)) }; };
const shoot = (g: Game, w: 'echo' | 'pulse', p: Vec3) => run(g, 1, { select: w, fireEdge: true, ...aim(g, p) });
const listen = (g: Game) => { g.state.scan = { phase: 'listen', t: 0, next: 0, clueSent: false }; };

describe('roll call', () => {
  it('first scan is ten seconds after power: 2 s warning, 3 s window, then 25-35 s', () => {
    const g = place(save('av', 3), { x: 33, z: 5 }, 0, far); g.state.scan = { phase: 'idle', t: 0, next: 10, clueSent: false };
    const s = of(run(g, 60 * 52), 'scan'), t = s.map(e => (e.tick - 600) / 60);
    expect(s.slice(0, 4).map(e => e.phase)).toEqual(['warning', 'listen', 'end', 'warning']);
    expect(t[0]).toBeCloseTo(10, 0); expect(t[1] - t[0]).toBeCloseTo(2, 1); expect(t[2] - t[1]).toBeCloseTo(3, 1);
    expect(t[3] - t[2]).toBeGreaterThan(24.9); expect(t[3] - t[2]).toBeLessThan(35.1);
  });
  it('moving sends one fixed clue; looking around sends none', () => {
    const g = place(save('av', 3), { x: 33, z: 5 }, 0, far); listen(g);
    expect(of(run(g, 60, () => ({ yaw: g.state.player.yaw + 0.1 })), 'scanClue')).toHaveLength(0);
    const start = { ...g.state.player.pos }, log = run(g, 90, { moveX: 1 });
    expect(of(log, 'scanClue')).toHaveLength(1);
    expect(g.state.teacher.mode).toBe('investigate');
    expect(Math.hypot(g.state.teacher.evidence!.pos.x - start.x, g.state.teacher.evidence!.pos.z - start.z)).toBeLessThan(0.1);
  });
  it('a hidden player is safe; an Echo supplies the false position', () => {
    const g = place(save('science', 6), { x: 21, z: 21 }, 0, { x: 30, z: 11 }); listen(g);
    const log = shoot(g, 'echo', { x: 15, y: 1.5, z: 23.95 });
    expect(of(log, 'scanClue')).toHaveLength(0);
    expect(g.state.teacher.evidence).toMatchObject({ source: 'echo' });
    expect(g.state.teacher.evidence!.pos.x).toBeCloseTo(15, 0);
  });
  it('does not begin during a chase', () => {
    const g = place(save('av', 3), { x: 12, z: 20 }, 0, { x: 12, z: 8 }, Math.PI);
    g.state.scan = { phase: 'idle', t: 9.9, next: 10, clueSent: false }; g.state.teacher.mode = 'chase'; g.state.teacher.evidence = { pos: { x: 12, z: 20 }, tick: 0, source: 'sight', locker: null };
    expect(of(run(g, 60), 'scan')).toHaveLength(0);
  });
});
describe('Echo Caster', () => {
  it('opens the case through the receiver, cools down five seconds, clicks when empty', () => {
    const g = place(save('science', 4), { x: 22, z: 17.6 }, 0, far);
    expect(of(shoot(g, 'echo', T3.receiver), 'echo')[0].hit).toBe('receiver');
    expect(g.state.facts.has('caseOpen')).toBe(true); expect(g.state.decoy).not.toBeNull();
    expect(of(shoot(g, 'echo', T3.receiver), 'emptyClick')).toHaveLength(1);
    run(g, 181); expect(g.state.decoy).toBeNull();
    run(g, 120); expect(of(shoot(g, 'echo', T3.receiver), 'echo')).toHaveLength(1);
  });
  it('draws an investigating teacher but not one who can see you', () => {
    const g = place(save('science', 4), { x: 26, z: 21 }, 0, { x: 30, z: 14 }, 0);
    shoot(g, 'echo', { x: 20, y: 0, z: 22 }); expect(g.state.teacher.mode).toBe('investigate');
    const h = place(save('science', 4), { x: 26, z: 21 }, 0, { x: 26.5, z: 15.5 }, Math.PI);
    run(h, 40, {}, x => x.state.teacher.mode === 'chase' && x.state.teacher.canSee); shoot(h, 'echo', { x: 20, y: 0, z: 22 });
    expect(h.state.teacher.mode).toBe('chase'); expect(h.state.teacher.evidence!.source).toBe('sight');
  });
  it('does not stun', () => {
    const g = place(save('science', 6), { x: 21, z: 22 }, 0, { x: 24, z: 22 }, 0);
    expect(of(shoot(g, 'echo', { x: 24, y: 1.2, z: 22 }), 'echo')[0].hit).toBe('alien'); expect(g.state.teacher.mode).not.toBe('stunned');
  });
});
describe('Pulse Driver', () => {
  it('has two charges, 0.6 s apart, one back every six seconds', () => {
    const g = place(save('science', 6), { x: 21, z: 22 }, 0, far), wall = { x: 21, y: 1, z: 23.9 };
    expect(of(shoot(g, 'pulse', wall), 'pulse')).toHaveLength(1);
    expect(of(shoot(g, 'pulse', wall), 'emptyClick')).toHaveLength(1);
    run(g, 40); shoot(g, 'pulse', wall); expect(g.state.player.pulseCharges).toBe(0);
    run(g, 40); expect(of(shoot(g, 'pulse', wall), 'emptyClick')).toHaveLength(1); expect(g.state.player.pulseCharges).toBe(0);
    run(g, 60 * 12); expect(g.state.player.pulseCharges).toBe(2);
  });
  it('stuns for 2.5 s, interrupts a reach, then four seconds of immunity', () => {
    const g = place(save('science', 6), { x: 21, z: 22 }, 0, { x: 22, z: 22 }, Math.PI / 2);
    run(g, 60, {}, x => x.state.teacher.reach > 0.3);
    shoot(g, 'pulse', { x: g.state.teacher.pos.x, y: 1.3, z: g.state.teacher.pos.z });
    expect(g.state.teacher).toMatchObject({ mode: 'stunned', reach: 0 });
    g.state.player.pos = { x: 16, z: 22 };
    run(g, 148); expect(g.state.teacher.mode).toBe('stunned'); run(g, 4); expect(g.state.teacher.immune).toBeGreaterThan(3.9);
    run(g, 30); expect(of(shoot(g, 'pulse', { x: g.state.teacher.pos.x, y: 1.3, z: g.state.teacher.pos.z }), 'pulse')[0].hit).toBe('immune');
  });
  it('breaks the lock only from inside Science; walls and doors stop shots', () => {
    const out = place(save('science', 6), { x: 12, z: 19 }, 0, far);
    expect(of(shoot(out, 'pulse', T3.lock), 'pulse')[0].hit).toBe('surface'); expect(out.state.facts.has('lockBroken')).toBe(false);
    const g = place(save('science', 6), { x: 17, z: 20 }, 0, far); g.state.scan.next = 1e9;
    expect(of(shoot(g, 'pulse', T3.lock), 'pulse')[0].hit).toBe('lock'); expect(g.state.facts.has('lockBroken')).toBe(true);
    const lib = place(save('science', 6), { x: 22, z: 9 }, 0, far);
    shoot(lib, 'echo', T3.receiver); shoot(lib, 'pulse', T3.lock); expect(lib.state.facts.has('lockBroken')).toBe(false);
  });
});
describe('anchors', () => {
  const near = (id: AnchorId) => { const a = anchorPos[id]; return { x: a.x - Math.sin(a.face) * 3, z: a.z - Math.cos(a.face) * 3 }; };
  const finish = (g: Game, id: AnchorId) => { g.state.player.echoCooldown = 0; g.state.player.pulseGap = 0; g.state.player.pulseCharges = 2; g.state.player.pos = near(id); shoot(g, 'echo', anchorPos[id]); return shoot(g, 'pulse', anchorPos[id]); };
  it('deflects while closed, opens for eight seconds, reopens, and counts once', () => {
    const g = place(save('gym', 7), near('anchorA'), 0, far);
    expect(of(shoot(g, 'pulse', anchorPos.anchorA), 'pulse')[0].hit).toBe('closed');
    shoot(g, 'echo', anchorPos.anchorA); run(g, 470); expect(g.state.anchors.anchorA.open).toBeGreaterThan(0);
    expect(of(run(g, 20), 'anchorClose')).toHaveLength(1);
    expect(of(finish(g, 'anchorA'), 'anchorBreak')).toHaveLength(1);
    expect(of(finish(g, 'anchorA'), 'anchorBreak')).toHaveLength(0);
    expect([...g.state.broken]).toEqual(['anchorA']); expect(g.saved.broken).toEqual(['anchorA']);
  });
  it('the last break beats a capture due on the same tick', () => {
    const g = place(save('gym', 7, ['anchorA', 'anchorB']), near('anchorC'), 0, far);
    shoot(g, 'echo', anchorPos.anchorC);
    const p = g.state.player.pos;
    Object.assign(g.state.teacher, { pos: { x: p.x - 0.8, z: p.z }, yaw: yawTo({ x: p.x - 0.8, z: p.z }, p), mode: 'chase', reach: 0.55 - 1e-6 });
    step(g, { ...neutralInput(g.state), select: 'pulse', fireEdge: true, ...aim(g, anchorPos.anchorC) });
    expect(of(g.events, 'captured')).toHaveLength(0);
    expect(g.state.phase).toBe('play'); expect(g.state.teacher.mode).toBe('defeated'); expect(g.state.facts.has('defeated')).toBe(true);
    run(g, 600); expect(g.state.phase).toBe('play'); expect(g.state.scan.phase).toBe('off');
  });
});
