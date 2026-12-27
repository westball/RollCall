export default async (page, shot) => {
  await page.waitForFunction(() => window.ui);
  const r = f => page.evaluate(f), w = ms => page.waitForTimeout(ms);
  for (const [vw, vh] of [[1280, 720], [1920, 1080], [1024, 600]]) {
    await page.setViewportSize({ width: vw, height: vh });
    const s = async n => { await w(250); await shot(`${vw}-${n}`); const o = await r(() => { const e = document.querySelector('.screen:not([hidden])'); return e && e.scrollHeight - e.clientHeight; }); if (o > 0) console.log(vw, n, 'scrolls by', o); };
    await r(() => ui.showTitle({ canContinue: true, notice: 'The old save was from another version, so it was set aside.' })); await w(3400); await s('title');
    for (const p of ['help', 'settings', 'start']) { await page.click(`[data-do=${p}]`); await s(p); await page.click('[data-do=menu]'); }
    await r(() => { ui.hideAll(); st.phase = 'play'; hud(); ev({ type: 'line', line: 'juneLibrary', at: { x: 5, y: 1, z: 12 } }); ev({ type: 'taps', at: { x: 12, y: 1, z: 2 } }); ev({ type: 'scan', phase: 'listen' }); ui.setTabOnly(true); hud(); });
    await w(500); await s('hud');
    await r(() => { ui.setMap(true, st); st.scan.phase = 'warning'; hud(); }); await w(300); await s('map');
    await r(() => { ui.setMap(false); st.phase = 'intro'; st.scan.phase = 'idle'; st.player.hidden = 'lockerA'; st.teacher.lesson = 'book'; hud({ prompt: { verb: 'Leave', target: 'lockerA' } }); }); await s('hidden');
    await r(() => { st.player.hidden = null; st.teacher.lesson = null; ui.showPause(); }); await s('pause');
    await r(() => ui.showCaptured('She saw you get in.', true)); await w(500); await s('captured');
    await r(() => ui.showResults({ ticks: 36120, captures: 2 })); await w(3200); await s('results');
    await r(() => ui.showError('webgl', 'Roll Call needs WebGL 2. Try a current version of Chrome, Edge or Firefox.')); await s('error');
  }
  // input behaviour
  const out = await page.evaluate(async () => {
    const k = (t, c, o = {}) => dispatchEvent(new KeyboardEvent(t, { code: c, ...o })), A = [];
    ui.hideAll(); st.phase = 'intro'; hud(); log.length = 0; k('keydown', 'Enter'); A.push(['skip', log.join()]);
    ctl.enabled = true; k('keydown', 'KeyW'); k('keydown', 'KeyC'); k('keydown', 'KeyC', { repeat: true }); k('keydown', 'KeyE');
    const a = ctl.sample(null), b = ctl.sample(null); A.push(['edges', a.crouchEdge && a.useEdge && a.moveZ === 1 && !b.crouchEdge && !b.useEdge && b.moveZ === 1]);
    ctl.setView(2, 1); const c = ctl.sample({ face: 0 }); A.push(['clamp', (c.yaw * 57.3).toFixed(0), (c.pitch * 57.3).toFixed(0)]);
    dispatchEvent(new WheelEvent('wheel', { deltaY: 5 })); const w1 = ctl.sample(null).select; dispatchEvent(new WheelEvent('wheel', { deltaY: 5 })); A.push(['wheel', w1, ctl.sample(null).select]);
    ctl.clear(); A.push(['clear', ctl.sample(null).moveZ]); ctl.enabled = false;
    ui.showCaptured('x', false); log.length = 0; k('keydown', 'KeyE'); const early = log.length; await new Promise(r => setTimeout(r, 450)); k('keydown', 'KeyE'); A.push(['retry', early, log.join()]);
    return A;
  }); console.log(JSON.stringify(out));
  await r(() => { ui.hideAll(); ctl.enabled = true; ctl.setView(0, 0); }); await page.mouse.click(600, 300); await w(400);
  console.log('lock', await r(() => [ctl.locked, ctl.mode, ctl.sample(null).fireEdge]));
  await page.mouse.click(600, 300); console.log('fire', await r(() => ctl.sample(null).fireEdge));
  await page.mouse.move(640, 300); console.log('yaw after right move', await r(() => ctl.yaw));
};
