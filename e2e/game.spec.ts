import { expect, test, type Page } from '@playwright/test';
const DEV = 'http://127.0.0.1:5190/?manual', PROD = 'http://127.0.0.1:5191/games/roll-call/';
declare const __rc: any;
const errors = (page: Page) => { const e: string[] = []; page.on('pageerror', x => e.push(x.message)); page.on('console', m => m.type() === 'error' && e.push(m.text())); return e; };
async function dev(page: Page) {
  await page.goto(DEV); await page.waitForFunction(() => document.title === 'ready');
  await page.evaluate(() => { const r = __rc.stage.renderer; (window as any).real = r.render.bind(r); r.render = () => {}; }); // logic only, unless a test asks for a frame
}
const FACTS = ['revealed', 'lessonDone', 'powered', 'hasEcho', 'caseOpen', 'hasPulse', 'lockBroken', 'defeated'];
const save = (checkpoint: string, n: number, broken: string[] = []) => ({ schema: 1, mapVersion: 1, checkpoint, facts: FACTS.slice(0, n), broken, seed: 104, elapsedTicks: 600, captures: 1 });

test('production build from a subdirectory: start, skip, move, pause, reload, continue', async ({ page }) => {
  const e = errors(page);
  await page.goto(PROD);
  await page.getByRole('button', { name: 'Answer attendance' }).click({ timeout: 60000 });
  await expect(page.locator('.skip')).toBeVisible({ timeout: 30000 });
  expect(await page.evaluate(() => '__rc' in window)).toBe(false);
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('rollcall.run.v1') ?? '{}').checkpoint), { timeout: 30000 }).toBe('door');
  await page.keyboard.down('KeyW'); await page.waitForTimeout(800); await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyP');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible({ timeout: 20000 });
  await page.setViewportSize({ width: 800, height: 500 });
  await page.reload();
  await expect(page.getByRole('button', { name: /continue/i })).toBeVisible({ timeout: 60000 });
  expect(e).toEqual([]);
});

test('the whole story plays from attendance to results through input alone', async ({ page }) => {
  const e = errors(page); await dev(page);
  await page.evaluate(async () => { const { createBot } = await import('/tests/bot.ts' as string); (window as any).bot = createBot({ anchors: ['anchorC', 'anchorA', 'anchorB'] }); __rc.begin(__rc.createGame(7)); });
  for (let i = 0; i < 12; i++) {
    await page.waitForFunction(() => __rc.mode === 'play');
    const mode = await page.evaluate(() => { const w = window as any; for (let i = 0; i < 60 * 600 && __rc.mode === 'play'; i++) { __rc.tick(w.bot(__rc.game)); if (i % 6 === 0) { __rc.draw(); __rc.hud(); } } return __rc.mode; });
    if (mode === 'outro') break;
    expect(mode).toBe('captured'); await page.evaluate(() => __rc.advance(1)); await page.waitForTimeout(400); await page.keyboard.press('Enter');
  }
  await page.evaluate(() => { for (let i = 0; i < 200; i++) __rc.advance(0.1); });
  await expect(page.getByText('Dismissed')).toBeVisible();
  await page.getByRole('button', { name: 'Replay' }).click(); await page.waitForFunction(() => __rc.mode === 'play');
  expect(await page.evaluate(() => { const s = __rc.game.state; return [s.phase, s.facts.size, s.captures, s.tick]; })).toEqual(['intro', 0, 0, 0]);
  expect(e).toEqual([]);
});

test('every checkpoint restores, ten restarts leak nothing, and no shader is built after loading', async ({ page }) => {
  const e = errors(page); await dev(page);
  const runs = [save('door', 1), save('library', 2), save('av', 3), save('science', 4), save('science', 6), save('gym', 7), save('gym', 7, ['anchorB']), save('exit', 8, ['anchorA', 'anchorB', 'anchorC'])];
  const cycle = async () => { for (const r of runs) { await page.evaluate(r => __rc.begin(__rc.gameFromSave(r)), r); await page.waitForFunction(() => __rc.mode === 'play'); await page.evaluate(() => { for (let i = 0; i < 90; i++) { __rc.tick(); __rc.draw(); } const st = __rc.stage; (window as any).real(st.scene, st.camera); }); } };
  const count = () => page.evaluate(() => { let n = 0; __rc.stage.scene.traverse(() => n++); return { objects: n, geo: __rc.stage.renderer.info.memory.geometries, tex: __rc.stage.renderer.info.memory.textures, audio: __rc.audio.stats().nodes, shaders: __rc.stage.renderer.info.programs.length }; });
  const built = (await count()).shaders; await cycle(); await page.waitForTimeout(2500); const a = await count();
  await cycle(); await cycle(); await page.waitForTimeout(2500); const b = await count();
  console.log('memory', JSON.stringify(a), JSON.stringify(b));
  expect(a.geo).toBeGreaterThan(20); expect(b.objects).toBe(a.objects); expect(b.geo).toBe(a.geo); expect(b.tex).toBe(a.tex); expect(b.shaders).toBe(built); expect(b.audio).toBeLessThanOrEqual(a.audio + 12);
  expect(e).toEqual([]);
});

test('losing the window mid-reach freezes everything until the player resumes', async ({ page }) => {
  await dev(page);
  await page.evaluate(r => __rc.begin(__rc.gameFromSave(r)), save('library', 2)); await page.waitForFunction(() => __rc.mode === 'play');
  const before = await page.evaluate(() => { const s = __rc.game.state; s.grace = 0; s.teacher.mode = 'chase'; s.teacher.reach = 0.3; window.dispatchEvent(new Event('blur')); const t = s.tick; for (let i = 0; i < 300; i++) __rc.advance(0.1); return [__rc.mode, s.tick - t, s.teacher.reach]; });
  expect(before).toEqual(['paused', 0, 0.3]);
  await page.getByRole('button', { name: 'Resume' }).click(); await page.waitForFunction(() => __rc.mode === 'play');
});

test('a corrupt save is explained, and blocked storage still allows play', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('rollcall.run.v1', '{"schema":1,"facts":["defeated"]}'); } catch { /* */ } });
  await dev(page); await expect(page.getByText(/could not be read/)).toBeVisible();
  const p2 = await page.context().browser()!.newPage();
  await p2.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }));
  const e = errors(p2); await dev(p2);
  await expect(p2.getByText('Progress available for this tab only')).toBeVisible();
  await p2.evaluate(r => __rc.begin(__rc.gameFromSave(r)), save('library', 2)); await p2.waitForFunction(() => __rc.mode === 'play'); await p2.evaluate(() => __rc.tick());
  expect(e).toEqual([]); await p2.close();
});
