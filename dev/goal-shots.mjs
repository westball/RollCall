// Every objective stage with the real scene behind it. ONLY=a,b SIZE=1280x720 Q=high node tools/shot.mjs <url>/?manual out/ dev/goal-shots.mjs
export default async (page, shot) => {
  const [w, h] = (process.env.SIZE ?? '1280x720').split('x').map(Number); await page.setViewportSize({ width: w, height: h });
  const ready = () => page.waitForFunction(() => document.title === 'ready', null, { timeout: 180000 }); await ready();
  if (process.env.Q || process.env.HELP) { await page.evaluate(([q, h]) => { const s = __rc.store.loadSettings() ?? {}; __rc.store.saveSettings({ ...__rc.ui.settings, ...s, ...(q ? { graphics: q } : {}), ...(h ? { objectiveHelp: h } : {}) }); }, [process.env.Q, process.env.HELP]); await page.reload(); await page.waitForTimeout(300); await ready(); }
  await page.evaluate(() => { const r = __rc.stage.renderer, real = r.render.bind(r); r.render = (s, c) => { if (window.draws !== false) real(s, c); }; });
  const F = ['revealed', 'lessonDone', 'powered', 'hasEcho', 'caseOpen', 'hasPulse', 'lockBroken'];
  const save = (checkpoint, n, broken = []) => ({ schema: 1, mapVersion: 1, checkpoint, facts: checkpoint === 'exit' ? [...F, 'defeated'] : F.slice(0, n), broken, seed: 104, elapsedTicks: 9000, captures: 0 });
  const go = async (name, sv, o) => {
    await page.evaluate(sv => { window.draws = false; __rc.begin(sv ? __rc.gameFromSave(sv) : __rc.createGame(104)); }, sv);
    await page.waitForFunction(() => __rc.mode === 'play');
    await page.evaluate(o => {
      const n = { moveX: 0, moveZ: 0, yaw: o.yaw, pitch: o.pitch ?? 0, sprint: false, crouchEdge: false, useEdge: false, fireEdge: false, lightEdge: false, select: null }, G = () => __rc.game.state, N = o.ticks ?? 420;
      for (let i = 0; i < N; i++) {
        const s = G(); if (o.at) Object.assign(s.player.pos, { x: o.at[0], z: o.at[1] }); s.grace = 9; s.player.light = !!o.light; if (o.weapon) s.player.weapon = o.weapon;
        if (o.intro) s.intro.step = o.intro; if (o.stall) __rc.game.track.idle = o.stall; if (o.scan) Object.assign(s.scan, { phase: 'listen', t: 1 }); else s.scan.next = 1e9;
        const t = s.teacher, put = () => { if (o.t) { Object.assign(t.pos, { x: o.t[0], z: o.t[1] }); t.yaw = o.t[2] ?? 0; t.mode = o.mode ?? 'patrol'; t.recog = 0; } }; put();
        if (o.hide) { s.player.hidden = o.hide; if (o.lesson) t.lesson = o.lesson; if (o.mode === 'inspect') { t.inspecting = o.hide; t.reach = 0; } }
        __rc.controls.setView(o.yaw, o.pitch ?? 0); __rc.tick({ ...n, ...(i === N - 20 ? o.act : {}) }); put(); if (o.open) s.anchors[o.open].open = 4.2;
        if (o.map && i === N - 2) __rc.controls.onKey('tab-down');
        __rc.draw(); __rc.hud();
      }
      window.draws = true; __rc.draw(); __rc.draw(); window.draws = false;
    }, o);
    await page.waitForTimeout(700); await shot(name);
    if (o.map) await page.evaluate(() => __rc.controls.onKey('tab-up'));
  };
  const PI = Math.PI, far = [5, 9.4], L = process.env.ONLY?.split(',');
  const V = [
    ['01-answer', null, { at: [5.4, 7.6], yaw: 0.1, intro: 'yourTurn', ticks: 90 }],
    ['02-run-new', save('door', 1), { at: [8.6, 6.4], yaw: -PI / 2, t: [2, 9], ticks: 150 }],
    ['03-run-hall', save('door', 1), { at: [12, 7.4], yaw: 0, stall: 13, t: [5, 6], mode: 'chase', ticks: 300 }],
    ['04-hide', save('door', 1), { at: [16.6, 5], yaw: -0.7, t: [5, 6], mode: 'chase', stall: 13 }],
    ['05-hidden', save('door', 1), { at: [18.5, 0.7], yaw: PI, hide: 'lockerA', lesson: 'book', t: [22, 6] }],
    ['06-recorder-far', save('library', 2), { at: [19.6, 5.2], yaw: -PI / 2, t: far, stall: 13 }],
    ['07-recorder', save('av', 2), { at: [33.2, 6], yaw: -0.3, pitch: -0.12, t: far }],
    ['08-caster-east', save('av', 3), { at: [30, 11.2], yaw: PI, t: far, stall: 20 }],
    ['09-caster', save('av', 3), { at: [21.4, 18.4], yaw: 0.75, pitch: -0.1, t: far, stall: 20 }],
    ['10-glass', save('science', 4), { at: [23.4, 18.6], yaw: 0.05, t: far }],
    ['11-drawer', save('science', 5), { at: [23.3, 17.8], yaw: 0.1, pitch: -0.25, t: far }],
    ['12-lock-wrong', save('science', 6), { at: [17.6, 19.4], yaw: 1.45, weapon: 'echo', t: far, act: { fireEdge: true } }],
    ['13-gym-way', save('gym', 7), { at: [12, 19], yaw: PI, t: [30, 5], stall: 20 }],
    ['14-ring-new', save('gym', 7), { at: [22.6, 29.4], yaw: 0.3, t: [12, 36], ticks: 100 }],
    ['15-ring-open', save('gym', 7, ['anchorA']), { at: [21.6, 29], yaw: 0.1, weapon: 'echo', open: 'anchorB', t: [12, 36], scan: true }],
    ['16-ring-behind', save('gym', 7, ['anchorA', 'anchorB']), { at: [20, 30], yaw: 0.9, t: [12, 36] }],
    ['17-chase', save('av', 3), { at: [12, 11.5], yaw: 0, t: [12, 7.6, PI], mode: 'chase' }],
    ['18-stun', save('gym', 7), { at: [30, 25], yaw: 2.4, t: [24, 32, -0.7], mode: 'chase' }],
    ['19-exit', save('exit', 8, ['anchorA', 'anchorB', 'anchorC']), { at: [21, 33.4], yaw: PI, stall: 20 }],
    ['20-map', save('av', 3), { at: [30, 11.2], yaw: PI, t: far, map: true }],
    ['21-map-gym', save('gym', 7, ['anchorA']), { at: [18, 30], yaw: PI, t: [12, 36], map: true, scan: true }],
    ['22-seen-hide', save('av', 3), { at: [11, 16.6], yaw: PI / 2, hide: 'lockerWest', t: [12.4, 15], mode: 'inspect', ticks: 60 }]
  ].filter(v => !L || L.some(l => v[0].startsWith(l)));
  for (const [n, s, o] of V) await go(n, s, o);
};
