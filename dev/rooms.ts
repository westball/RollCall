/** Any room, any story state, through the real renderer. ?q=low|standard|high */
import '@fontsource/graduate/latin-400.css'; import '@fontsource/courier-prime/latin-400.css'; import '@fontsource/gochi-hand/latin-400.css';
import { createGame, skipIntro } from '../src/game/step.ts';
import { defaultSettings, type Quality } from '../src/ui/settings.ts';
import { Stage } from '../src/view/stage.ts';
import type { AnchorId, Fact } from '../src/game/types.ts';
await Promise.all(['40px Graduate', '20px "Courier Prime"', '20px "Gochi Hand"'].map(f => document.fonts.load(f)));
const q = (new URLSearchParams(location.search).get('q') ?? 'high') as Quality, settings = { ...defaultSettings(), graphics: q, objectiveHelp: 'off' as const };
const t0 = performance.now(), game = createGame(104); skipIntro(game); const stage = new Stage(document.querySelector('canvas')!, settings, game.state); const built = performance.now() - t0; stage.warm();
const school = (stage as any).school, real = stage.renderer.render.bind(stage.renderer); let draw = true; stage.renderer.render = (s: any, c: any) => { if (draw) real(s, c); };
let key = '';
Object.assign(window, { rc: { stage, game, school, stats: { ...school.stats, built: Math.round(built), warm: Math.round(performance.now() - t0 - built) },
  shot(facts: Fact[], broken: AnchorId[], x: number, y: number, z: number, yaw: number, pitch: number, o: any = {}) {
    const s = game.state; s.facts = new Set(facts); s.broken = new Set(broken); Object.assign(s.player.pos, { x, z }); s.player.eye = y; s.player.light = !!o.light; s.phase = 'play'; (s.player as any).hidden = null; s.teacher.mode = 'absent' as any; Object.assign(s.teacher.pos, { x: -40, z: -40 });
    const k = facts.join() + broken.join(); if (k !== key) { key = k; stage.sync(s); stage.warm(); }
    stage.mark(s); draw = false; for (let i = 0; i < 40; i++) stage.draw(s, 1, 0.05, { yaw, pitch }, { title: false, settings }); draw = true; (stage as any).hands.group.scale.setScalar(o.hands ? 0.86 : 1e-4); if (o.flash) school.strike = 0.13; if (o.dusk !== undefined) school.sky.dusk.value = o.dusk;
    stage.draw(s, 1, 0.016, { yaw, pitch }, { title: false, settings }); return JSON.stringify(stage.frame);
  } } });
document.title = 'ready';
