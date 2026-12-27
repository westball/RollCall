/** Benchmark build only (vite build --mode bench). A bot plays the story in real time; frame times and stills go to POST /report. */
import type { Game } from '../game/step.ts';
import type { Input } from '../game/types.ts';
import { createBot } from '../../tests/bot.ts';

interface Hooks { game(): Game; mode(): string; quality: string; frame: { calls: number; triangles: number; ms: number; scale: number }; canvas: HTMLCanvasElement; gl: WebGL2RenderingContext; bootMs: number; warmMs: object; programs(): number; retry(): void }
export function createBench(h: Hooks) {
  const bot = createBot({}), rooms: Record<string, number[]> = {}, hitches: { t: number; ms: number; where: string }[] = [], shots: { name: string; data: string }[] = [];
  const x = h.gl.getExtension('WEBGL_debug_renderer_info'), errors: string[] = [], t0 = performance.now(); const built = h.programs(); let last = 0, sentAt = t0, sent = 0, hidden = 0, calls = 0, tris = 0, done = false, shotAt = 0;
  addEventListener('error', e => errors.push(e.message));
  const q = (a: number[], p: number) => { const s = [...a].sort((m, n) => m - n); return +(s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0).toFixed(2); };
  const sum = (a: number[]) => ({ frames: a.length, median: q(a, 0.5), p95: q(a, 0.95), p99: q(a, 0.99), max: q(a, 1) });
  const send = async (final: boolean) => {
    const all = Object.values(rooms).flat();
    const report = { final, gpu: x ? h.gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : '', ua: navigator.userAgent, quality: h.quality, canvas: [h.canvas.width, h.canvas.height], view: [innerWidth, innerHeight, devicePixelRatio], bootMs: Math.round(h.bootMs), warmMs: h.warmMs, shadersBuiltLate: h.programs() - built, focused: document.hasFocus(), hiddenFrames: hidden, scale: h.frame.scale, worstCalls: calls, worstTriangles: tris,
      seconds: Math.round((performance.now() - t0) / 1000), captures: h.game().state.captures, mode: h.mode(), all: sum(all), rooms: Object.fromEntries(Object.entries(rooms).map(([k, v]) => [k, sum(v)])), hitches: hitches.sort((a, b) => b.ms - a.ms).slice(0, 25), errors, shots: shots.slice(sent) }; sent = shots.length; sentAt = performance.now();
    try { await fetch('/report', { method: 'POST', body: JSON.stringify(report) }); } catch { /* the console keeps a copy */ }
    console.log('BENCH ' + JSON.stringify({ ...report, shots: shots.length })); document.title = final ? 'bench done' : 'bench running';
  };
  return {
    input: (g: Game): Input => bot(g),
    /** After each drawn frame, in the same task, so the canvas can still be read. */
    frame() {
      const now = performance.now(), ms = now - last, s = h.game().state, mode = h.mode(), where = mode === 'play' ? s.phase === 'intro' ? 'intro' : s.player.room : mode; last = now;
      if (document.hidden) hidden++; else if (ms < 5000 && now - t0 > 500) { (rooms[where] ??= []).push(ms); if (ms > 34) hitches.push({ t: +((now - t0) / 1000).toFixed(1), ms: Math.round(ms), where: `${where} ${s.teacher.mode} tick ${s.tick}` }); }
      calls = Math.max(calls, h.frame.calls); tris = Math.max(tris, h.frame.triangles);
      if (now - shotAt > 9000 && shots.length < 24) { shotAt = now; shots.push({ name: `${String(shots.length).padStart(2, '0')}-${where}`, data: h.canvas.toDataURL('image/jpeg', 0.8) }); last = performance.now(); }
      if (!done && now - sentAt > 15000) { void send(false); last = performance.now(); } // closing the window early still leaves a report
      if (mode === 'captured') setTimeout(() => { if (h.mode() === 'captured') h.retry(); }, 1200);
      if (!done && (mode === 'results' || now - t0 > (Number(new URLSearchParams(location.search).get("s")) || 400) * 1000)) { done = true; void send(true); }
    }
  };
}
