// node tools/shot.mjs <url> <out-prefix> [js-file]   js-file default-exports async (page, shot) => {}
import { chromium } from '@playwright/test';
import path from 'node:path';
const [url, out, js] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', m => m.type() !== 'debug' && console.log('[page]', m.text().slice(0, 400))); page.on('pageerror', e => console.log('[error]', e.message));
if (process.env.GRAPHICS) await page.addInitScript(g => { try { localStorage.setItem('rollcall.settings.v1', JSON.stringify({ graphics: g })); } catch {} }, process.env.GRAPHICS);
await page.goto(url, { waitUntil: 'load' });
const shot = n => page.screenshot({ path: `${out}${n ?? ''}.jpg`, type: 'jpeg', quality: 80 });
try { if (js) await (await import(path.resolve(js))).default(page, shot); else { await page.waitForTimeout(1500); await shot(); } } finally { await b.close(); }
