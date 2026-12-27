// Plays the whole story with the bot in the real page and saves frames at key moments. Usage: tools/shot.mjs <dev url>/?manual out/ tools/tour.mjs
export default async (page, shot) => {
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 90000 });
  await page.evaluate(() => { const r = __rc.stage.renderer; window.real = r.render.bind(r); window.draws = true; r.render = (s, c) => { if (window.draws) window.real(s, c); }; });
  const snap = async n => { await page.evaluate(() => { window.draws = true; __rc.mode === 'outro' || __rc.mode === 'results' ? __rc.advance(0) : __rc.draw(); if (__rc.mode === 'play') __rc.hud(); }); await shot(n); await page.evaluate(() => { window.draws = false; }); };
  await page.evaluate(() => { window.draws = false; for (let i = 0; i < 90; i++) __rc.stage.draw(__rc.game.state, 1, 0.1, { yaw: 0, pitch: 0 }, { title: true, settings: { brightness: 1, reducedMotion: false } }); });
  await snap('00-title');
  await page.evaluate(async () => { const { createBot } = await import('/tests/bot.ts'); window.bot = createBot({}); __rc.begin(__rc.createGame(104)); });
  await page.waitForFunction(() => __rc.mode === 'play');
  let n = 1; const log = [];
  for (let guard = 0; guard < 400; guard++) {
    const r = await page.evaluate(() => {
      const want = new Set(['introStep', 'fact', 'bookFixed', 'noteOut', 'reach', 'captured', 'scan', 'echo', 'pulse', 'anchorOpen', 'anchorBreak', 'friendWindow', 'lockerHandle']);
      window.delay ??= 0; 
      for (let i = 0; i < 900; i++) {
        if (__rc.mode !== 'play') return { stop: __rc.mode, t: __rc.game.state.tick };
        __rc.tick(window.bot(__rc.game)); if (i % 2 === 0) { __rc.draw(); __rc.hud(); }
        const e = __rc.game.events.find(e => want.has(e.type) && e.phase !== 'end'); if (e && !window.delay) { window.delay = e.type === 'introStep' && ['shadow','turn'].includes(e.step) ? 75 : e.type === 'bookFixed' ? 2 : e.type==='pulse'||e.type==='echo' ? 5 : 24; window.what = e.type + '-' + (e.step ?? e.fact ?? e.phase ?? e.hit ?? e.id ?? ''); }
        if (window.delay && --window.delay === 0) return { what: window.what, t: __rc.game.state.tick, mode: __rc.game.state.teacher.mode, room: __rc.game.state.player.room };
      }
      return { t: __rc.game.state.tick, idle: true, room: __rc.game.state.player.room };
    });
    if (r.idle) { if (process.env.IDLE) await snap(String(n++).padStart(2, '0') + '-idle'); continue; }
    if (r.what) { log.push(n + ' ' + JSON.stringify(r)); await snap(String(n++).padStart(2, '0') + '-' + r.what); continue; }
    if (r.stop === 'captured') { await page.evaluate(() => __rc.advance(1)); await page.waitForTimeout(500); await snap(String(n++).padStart(2, '0') + '-caught'); await page.keyboard.press('Enter'); await page.waitForFunction(() => __rc.mode === 'play'); continue; }
    if (r.stop === 'outro') break;
    console.log('stopped', JSON.stringify(r)); break;
  }
  for (const [i, dt] of [[1, 3], [2, 4], [3, 6]]) { await page.evaluate(d => { for (let k = 0; k < d * 20; k++) __rc.advance(0.05); }, dt); await snap('90-outro' + i); }
  await page.evaluate(() => { for (let k = 0; k < 80; k++) __rc.advance(0.05); }); await snap('95-results');
  console.log(log.join('\n'), await page.evaluate(() => JSON.stringify({ mode: __rc.mode, frame: __rc.stage.frame, tick: __rc.game.state.tick, cap: __rc.game.state.captures })));
};
