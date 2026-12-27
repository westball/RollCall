/** Plays the whole game through Input alone. It may look at state the way a player looks at the screen; it never changes it. */
import { neutralInput, promptFor, type Game } from '../src/game/step.ts';
import { ANCHORS, LOCKERS, type AnchorId, type Input, type LockerId, type Vec2, type Vec3 } from '../src/game/types.ts';
import { anchorPos, lockers, T3 } from '../src/world/level.ts';

export interface BotOptions { anchors?: AnchorId[]; /** never defends or hides after the first lesson */ reckless?: boolean }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

export function createBot(opt: BotOptions = {}): (g: Game) => Input {
  const order = opt.anchors ?? ANCHORS;
  let path: Vec2[] = [], pathKey = '', pathTick = -1e9, hideFor: LockerId | null = null, saveBreath = false;

  return g => {
    const s = g.state, p = s.player, t = s.teacher, i = neutralInput(s), eye = { x: p.pos.x, y: p.eye, z: p.pos.z };
    const press = s.tick % 12 === 0;
    /** Turns like a hand on a mouse; true once on target. */
    const aim = (to: Vec3, rate = 0.13): boolean => {
      const dy = wrap(Math.atan2(-(to.x - eye.x), -(to.z - eye.z)) - p.yaw), dp = Math.atan2(to.y - eye.y, Math.hypot(to.x - eye.x, to.z - eye.z)) - p.pitch;
      i.yaw = p.yaw + Math.max(-rate, Math.min(rate, dy)); i.pitch = p.pitch + Math.max(-rate, Math.min(rate, dp));
      return Math.abs(dy) < 0.02 && Math.abs(dp) < 0.02;
    };
    const walk = (to: Vec2, sprint: boolean, look?: Vec3): boolean => {
      if (dist(p.pos, to) < 0.25) return true;
      const key = `${to.x},${to.z}`;
      if (key !== pathKey || s.tick - pathTick > 45 || !path.length) { path = g.world.player.path(p.pos, to) ?? []; pathKey = key; pathTick = s.tick; }
      while (path.length > 1 && dist(p.pos, path[0]) < 0.12) path.shift();
      const w = path[0]; if (!w) return false;
      const yaw = Math.atan2(-(w.x - p.pos.x), -(w.z - p.pos.z));
      if (look) aim(look); else aim({ x: w.x, y: p.eye, z: w.z });
      const rel = wrap(yaw - i.yaw);
      i.moveZ = Math.cos(rel); i.moveX = -Math.sin(rel);
      if (p.stamina < 0.05) saveBreath = true; if (p.stamina > 0.6) saveBreath = false;
      i.sprint = sprint && !saveBreath;
      return false;
    };
    const use = (stand: Vec2, at: Vec3, target: string, sprint = false) => {
      if (promptFor(g)?.target === target && dist(p.pos, stand) < 0.9) { aim(at); i.useEdge = press; return; }
      if (walk(stand, sprint)) aim(at); 
    };
    const has = s.facts.has.bind(s.facts);
    const hide = (id: LockerId, sprint: boolean) => { const l = lockers[id]; use(l.stand, { x: l.inside.x, y: 1.3, z: l.inside.z }, id, sprint); };

    if (s.phase === 'intro') {
      if (s.intro.step === 'shadow') aim({ x: 4.4, y: 1.9, z: 0 }, 0.05);
      i.useEdge = s.intro.step === 'yourTurn' && press; return i;
    }
    if (s.phase !== 'play') return i;

    const inspected = t.mode === 'inspect' && t.inspecting === p.hidden;
    if (p.hidden) {
      const near = dist(t.pos, p.pos);
      const wait = !has('lessonDone') ? !inspected : t.mode !== 'patrol' && t.mode !== 'defeated' ? near < 14 && p.hiddenT < 25 : near < 5 && p.hiddenT < 25;
      if (!wait && s.scan.phase !== 'listen') { i.useEdge = press; hideFor = null; }
      return i;
    }
    if (!has('lessonDone')) { hide(s.captures % 2 ? 'lockerB' : 'lockerA', true); return i; }

    const mid = { x: t.pos.x, y: 1.25, z: t.pos.z }, danger = t.mode === 'chase' || t.mode === 'inspect' || t.reach > 0, gap = dist(t.pos, p.pos);
    const inView = g.world.solids.length > 0 && gap < 15 && g.world.player.lineClear(p.pos, t.pos, 0.02);
    if (!opt.reckless && danger) {
      if (has('hasPulse') && p.pulseCharges > 0 && t.immune <= 0 && inView && gap < 7) {
        if (p.weapon !== 'pulse') i.select = 'pulse';
        if (aim(mid, 0.2) && p.weapon === 'pulse' && p.pulseGap <= 0) i.fireEdge = true;
        i.moveZ = -1; return i;
      }
      // run for whichever cabinet we reach well before she does
      if (!hideFor || s.tick % 60 === 0) {
        const score = (id: LockerId) => {
          const st = lockers[id].stand, way = g.world.player.path(p.pos, st); if (!way) return Infinity;
          let me = 0, close = Infinity, q: Vec2 = p.pos;
          for (const w of way) { const n = Math.max(1, Math.ceil(dist(q, w))); for (let k = 1; k <= n; k++) { const at = { x: q.x + (w.x - q.x) * k / n, z: q.z + (w.z - q.z) * k / n }; close = Math.min(close, dist(at, t.pos)); } me += dist(q, w); q = w; }
          return me - g.world.player.distance(t.pos, st) + (close < Math.min(3, gap - 0.5) ? 40 : 0) + (inView && me < 5 ? 15 : 0);
        };
        hideFor = LOCKERS.map(id => ({ id, v: score(id) })).sort((x, y) => x.v - y.v)[0].id;
      }
      if (!inView || dist(p.pos, lockers[hideFor].stand) > 2) {
        hide(hideFor, true); return i;
      }
    } else hideFor = null;
    // hold still for the listening window
    if (s.scan.phase === 'listen' && !danger) return i;
    const hurry = danger || t.mode === 'stunned' || t.immune > 0; // make the opening count
    if (!has('powered')) use({ x: 34, z: 3 }, T3.recorder, 'recorder', hurry);
    else if (!has('hasEcho')) use({ x: 19.9, z: 16.2 }, T3.caster, 'caster', hurry);
    else if (!has('caseOpen')) { if (walk({ x: 22.4, z: 17 }, hurry)) { if (p.weapon !== 'echo') i.select = 'echo'; else if (aim(T3.receiver)) i.fireEdge = p.echoCooldown <= 0; } }
    else if (!has('hasPulse')) use({ x: 23, z: 16.3 }, T3.driver, 'driver', hurry);
    else if (!has('lockBroken')) { if (walk({ x: 17, z: 19.8 }, hurry)) { if (p.weapon !== 'pulse') i.select = 'pulse'; else if (aim(T3.lock)) i.fireEdge = p.pulseGap <= 0 && p.pulseCharges > 0; } }
    else if (!has('defeated')) {
      const id = order.find(a => !s.broken.has(a))!, a = anchorPos[id], f = { x: -Math.sin(a.face), z: -Math.cos(a.face) };
      if (walk({ x: a.x + f.x * 2.6, z: a.z + f.z * 2.6 }, hurry || p.stamina > 0.9)) {
        const open = s.anchors[id].open > 0, want = open ? 'pulse' : 'echo';
        if (p.weapon !== want) i.select = want;
        else if (aim(a)) i.fireEdge = open ? p.pulseCharges > 0 && p.pulseGap <= 0 : p.echoCooldown <= 0 && p.pulseCharges > 0;
      }
    } else walk({ x: 21, z: 43 }, true);
    return i;
  };
}
