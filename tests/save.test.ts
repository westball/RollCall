import { describe, expect, it } from 'vitest';
import { createGame, gameFromSave, latestSave, objectiveFor, retry, skipIntro } from '../src/game/step.ts';
import { Store, validateSave } from '../src/game/save.ts';
import { sees } from '../src/actors/teacher.ts';
import { of, run, save } from './helpers.ts';

const all = [save('door', 1), save('library', 2), save('av', 3), save('science', 4), save('science', 5), save('science', 6), save('gym', 7), save('gym', 7, ['anchorB']), save('gym', 7, ['anchorA', 'anchorC']), save('exit', 8, ['anchorA', 'anchorB', 'anchorC']), save('complete', 9, ['anchorA', 'anchorB', 'anchorC'])];
describe('saves', () => {
  it('accepts the example in the brief', () => {
    expect(validateSave({ schema: 1, mapVersion: 1, checkpoint: 'gym', facts: ['revealed', 'lessonDone', 'powered', 'hasEcho', 'caseOpen', 'hasPulse', 'lockBroken'], broken: ['anchorB'], seed: 104, elapsedTicks: 23640, captures: 1 }).ok).toBe(true);
  });
  it('rejects damage', () => {
    const g = save('gym', 7);
    for (const bad of [null, 'x', [], {}, { ...g, schema: 2 }, { ...g, mapVersion: 9 }, { ...g, checkpoint: 'roof' }, { ...g, facts: [...g.facts].reverse() }, { ...g, facts: g.facts.slice(0, 4) }, { ...g, broken: ['anchorA', 'anchorA'] }, { ...g, broken: ['anchorZ'] }, { ...g, broken: ['anchorA', 'anchorB', 'anchorC'] }, { ...save('av', 3), broken: ['anchorA'] }, { ...g, seed: -1 }, { ...g, elapsedTicks: 1.5 }, { ...g, captures: NaN }]) expect(validateSave(bad).ok).toBe(false);
  });
  it.each(all.map((s, i) => [`${i} ${s.checkpoint}`, s] as const))('restores %s safely', (_, s) => {
    const g = gameFromSave(s);
    expect(validateSave(JSON.parse(JSON.stringify(latestSave(g))))).toMatchObject({ ok: true, save: s });
    expect(objectiveFor(g.state)).toBeTruthy();
    const p = { ...g.state.player.pos };
    if (s.checkpoint !== 'complete') { const log = run(g, 121); expect(of(log, 'restored')).toHaveLength(1); expect(of(log, 'captured')).toHaveLength(0); expect(g.state.teacher.mode).not.toBe('chase'); expect(g.state.player.pos).toEqual(p); if (s.checkpoint !== 'door') expect(sees(g)).toBe(false); }
    expect(g.state.scan.phase).toBe(['av', 'science', 'gym'].includes(s.checkpoint) ? 'idle' : 'off');
  });
  it('survives ten restarts without accumulating', () => {
    const g = createGame(3); skipIntro(g);
    for (let k = 0; k < 10; k++) { run(g, 200, { moveZ: 1 }); retry(g); expect(g.pending).toHaveLength(1); expect(g.state.player.pos).toEqual({ x: 7.5, z: 7 }); expect(g.state.teacher.pos).toEqual({ x: 5, z: 1.8 }); }
    expect(g.state.tick).toBeGreaterThanOrEqual(2000);
  });
  it('falls back to memory when storage is blocked or full', () => {
    const boom = () => { throw new Error('blocked'); };
    for (const s of [new Store(null), new Store({ getItem: boom, setItem: boom, removeItem: boom })]) {
      expect(s.persistent).toBe(false); expect(s.loadRun()).toBeNull(); s.saveRun(all[2]); expect(s.loadRun()).toMatchObject({ ok: true }); s.clearRun(); expect(s.loadRun()).toBeNull();
      s.saveSettings({ a: 1 }); expect(s.loadSettings()).toEqual({ a: 1 });
    }
    const m = new Map([['rollcall.run.v1', '{oops']]), s = new Store({ getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k) });
    expect(s.persistent).toBe(true); expect(s.loadRun()).toMatchObject({ ok: false });
  });
});
