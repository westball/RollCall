// Staged stills of single moments (dev build only).
export default async (page, shot) => {
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 });
  await page.evaluate(() => { const r = __rc.stage.renderer, real = r.render.bind(r); r.render = (s, c) => { if (window.draws) real(s, c); }; });
  const F = ['revealed', 'lessonDone', 'powered', 'hasEcho', 'caseOpen', 'hasPulse', 'lockBroken'];
  const save = (checkpoint, n, broken = []) => ({ schema: 1, mapVersion: 1, checkpoint, facts: checkpoint === 'exit' ? [...F, 'defeated'] : F.slice(0, n), broken, seed: 104, elapsedTicks: 9000, captures: 0 });
  const go = async (name, sv, o) => {
    await page.evaluate(sv => { window.draws = false; __rc.begin(__rc.gameFromSave(sv)); }, sv);
    await page.waitForFunction(() => __rc.mode === 'play');
    await page.evaluate(o => {
      const n = { moveX: 0, moveZ: 0, yaw: o.yaw, pitch: o.pitch ?? 0, sprint: false, crouchEdge: false, useEdge: false, fireEdge: false, lightEdge: false, select: null }, G = () => __rc.game.state;
      for (let i = 0; i < (o.ticks ?? 40); i++) {
        if (o.at) Object.assign(G().player.pos, { x: o.at[0], z: o.at[1] }); G().grace = 9; G().player.light = !!o.light;
        if (o.t) { Object.assign(G().teacher.pos, { x: o.t[0], z: o.t[1] }); G().teacher.yaw = o.t[2]; G().teacher.mode = o.mode ?? 'patrol'; if (o.speed) { G().teacher.travelled += o.speed / 60; G().teacher.speed = o.speed; } G().teacher.recog = 0; if (o.mode === 'stunned') G().teacher.t = 0.6; }
        __rc.controls.setView(o.yaw, o.pitch ?? 0);
        const s = o.shots?.[i]; __rc.tick({ ...n, ...(s ?? {}) });
        if (o.t) { Object.assign(G().teacher.pos, { x: o.t[0], z: o.t[1] }); G().teacher.yaw = o.t[2]; if (o.mode) G().teacher.mode = o.mode; if (o.reach) G().teacher.reach = o.reach; if (o.speed) G().teacher.speed = o.speed; }
        if (o.open) G().anchors[o.open].open = 5;
        if (o.map) __rc.controls.onKey('tab-down');
        __rc.draw(); __rc.hud();
      }
      window.draws = true; __rc.draw(); window.draws = false;
    }, o);
    await shot(name);
  };
  const L = process.env.ONLY?.split(',');
  const V = [
    ['chase', save('library', 2), { at: [12, 4], yaw: Math.PI, t: [12, 8, 0], mode: 'chase', speed: 3.8 }],
    ['chaselight', save('library', 2), { at: [22.5, 2], yaw: 1.5, light: true, t: [18.6, 2.2, -1.5], mode: 'chase', speed: 3.8 }],
    ['light', save('library', 2), { at: [18.6, 8.5], yaw: -0.6, light: true, t: [12, 20, 0] }],
    ['gym', save('gym', 7), { at: [30, 26], yaw: 2.4, t: [18, 32, -0.9], mode: 'patrol', speed: 1.6 }],
    ['anchorB', save('gym', 7), { at: [21, 28.5], yaw: 0, pitch: -0.02, t: [12, 36, 0], open: 'anchorB' }],
    ['anchorA', save('gym', 7, ['anchorB']), { at: [14, 31], yaw: 1.9, t: [22, 38, 0] }],
    ['gym2', save('gym', 7, ['anchorB', 'anchorA']), { at: [20.5, 27], yaw: Math.PI, t: [21, 33, 0], mode: 'stunned' }],
    ['dead', save('exit', 8, ['anchorA', 'anchorB', 'anchorC']), { at: [21, 33.4], yaw: 0, pitch: -0.3, ticks: 120 }],
    ['exit', save('exit', 8, ['anchorA', 'anchorB', 'anchorC']), { at: [21, 38.6], yaw: Math.PI, ticks: 260 }],
    ['science', save('science', 5), { at: [25, 21.5], yaw: 0.45, t: [14, 5, 0] }],
    ['lock', save('science', 6), { at: [17.5, 19.6], yaw: 1.45, t: [14, 5, 0] }],
    ['stun', save('gym', 7), { at: [30, 20], yaw: 0, t: [30, 16.5, Math.PI], mode: 'stunned', map: true }]
  ].filter(v => !L || L.includes(v[0]));
  for (const [n, s, o] of V) await go(n, s, o);
};
