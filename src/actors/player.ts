/** Player movement, cover, prompts and the noises they make. */
import { T, TICK } from '../content/tuning.ts';
import { lockers, roomAt, T3 } from '../world/level.ts';
import { clear, slide } from '../world/rays.ts';
import { LOCKERS, type Input, type LockerId, type Prompt, type Vec3 } from '../game/types.ts';
import { addFact, angle, emit, say } from '../game/story.ts';
import { aimOf, eyeOf } from './weapons.ts';
import { hear, scanOffence, sees, startLesson, witness } from './teacher.ts';
import type { Game } from '../game/step.ts';

const HIDE_YAW = 35 * Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function movePlayer(g: Game, i: Input) {
  const s = g.state, p = s.player;
  p.pitch = clamp(i.pitch, -1.45, 1.45);
  p.yaw = i.yaw;
  if (p.hidden) {
    p.yaw = lockers[p.hidden].face + clamp(angle(i.yaw - lockers[p.hidden].face), -HIDE_YAW, HIDE_YAW);
    p.pitch = clamp(p.pitch, -0.75, 0.5);
    p.hiddenT += TICK;
  } else if (!p.seated) {
    if (i.crouchEdge) p.crouched = !p.crouched;
    if (i.lightEdge) { p.light = !p.light; emit(g, { type: 'flashlight', on: p.light }); }
  }
  if (i.select === 'echo' && s.facts.has('hasEcho')) p.weapon = 'echo';
  if (i.select === 'pulse' && s.facts.has('hasPulse')) p.weapon = 'pulse';

  const len = Math.hypot(i.moveX, i.moveZ), free = !p.hidden && !p.seated, moving = free && len > 0.01;
  p.sprinting = moving && i.sprint && !p.crouched && p.stamina > 0 && (p.sprinting || p.stamina > 0.2);
  const max = p.sprinting ? T.player.sprint : p.crouched ? T.player.crouch : T.player.walk;
  const before = { ...p.pos };
  if (moving) {
    const k = max * TICK / Math.max(1, len), sn = Math.sin(p.yaw), cs = Math.cos(p.yaw);
    p.pos.x += (i.moveX * cs - i.moveZ * sn) * k;
    p.pos.z += (-i.moveX * sn - i.moveZ * cs) * k;
    slide(p.pos, T.player.radius, g.world.solids);
  }
  const d = Math.hypot(p.pos.x - before.x, p.pos.z - before.z);
  p.speed = d / TICK;
  if (p.sprinting) { p.stamina = Math.max(0, p.stamina - TICK / T.player.sprintSeconds); p.staminaWait = T.player.rechargeDelay; }
  else if (p.staminaWait > 0) p.staminaWait -= TICK;
  else p.stamina = Math.min(1, p.stamina + TICK / T.player.rechargeSeconds);
  const eye = p.seated ? T.player.seatedEye : p.crouched && !p.hidden ? T.player.crouchEye : T.player.eye;
  p.eye += (eye - p.eye) * Math.min(1, TICK * 12);
  p.room = roomAt(p.pos) ?? p.room;
  p.visited.add(p.room);

  if (d > 1e-4) {
    scanOffence(g);
    p.strideAcc += d;
    const stride = p.crouched ? 0.95 : T.noise.stride;
    if (p.strideAcc >= stride) {
      p.strideAcc -= stride;
      const gait = p.sprinting ? 'sprint' : p.crouched ? 'crouch' : 'walk';
      emit(g, { type: 'step', who: 'player', at: { x: p.pos.x, y: 0, z: p.pos.z }, gait });
      hear(g, p.pos, T.noise[gait], 'steps');
    }
  }
}

interface Candidate extends Prompt { at: Vec3; ignore?: string; r: number }
function candidates(g: Game): Candidate[] {
  const s = g.state, has = s.facts.has.bind(s.facts), out: Candidate[] = [], e = eyeOf(g);
  if (has('lessonDone') && !has('powered')) out.push({ verb: 'Play the recording', target: 'recorder', at: T3.recorder, ignore: 'recorderTable', r: 0.45 });
  if (has('powered') && !has('hasEcho')) out.push({ verb: 'Take the Echo Caster', target: 'caster', at: T3.caster, ignore: 'casterCase', r: 0.45 });
  if (has('caseOpen') && !has('hasPulse')) out.push({ verb: 'Take the Pulse Driver', target: 'driver', at: T3.driver, ignore: 'driverCase', r: 0.45 });
  if (has('revealed') && !has('defeated')) for (const id of LOCKERS) {
    const l = lockers[id], f = { x: -Math.sin(l.face), z: -Math.cos(l.face) }, x = l.inside.x + f.x * 0.3, z = l.inside.z + f.z * 0.3;
    if ((e.x - x) * f.x + (e.z - z) * f.z < 0.1) continue; // only from the door side
    const y = clamp(e.y + Math.tan(s.player.pitch) * Math.hypot(e.x - x, e.z - z), 0.3, 1.9);
    out.push({ verb: 'Hide', target: id, at: { x, y, z }, ignore: id, r: 0.42 });
  }
  return out;
}
export function promptFor(g: Game): Prompt | null {
  const s = g.state, p = s.player;
  if (s.phase === 'intro') return s.intro.step === 'yourTurn' ? { verb: 'Answer "Here"', target: 'attendance' } : null;
  if (s.phase !== 'play') return null;
  if (p.hidden) return blocked(g, p.hidden) ? { verb: 'Wait. She is right outside', target: 'blocked' } : { verb: 'Leave', target: p.hidden };
  const e = eyeOf(g), f = aimOf(p.yaw, p.pitch);
  let best: Candidate | null = null, score = Infinity;
  for (const c of candidates(g)) {
    const d = { x: c.at.x - e.x, y: c.at.y - e.y, z: c.at.z - e.z }, dist = Math.hypot(d.x, d.y, d.z);
    if (dist > T.player.reach) continue;
    const a = Math.acos(clamp((d.x * f.x + d.y * f.y + d.z * f.z) / dist, -1, 1));
    if (a > Math.atan2(c.r, dist) + 0.1 || a >= score || !clear(e, c.at, g.world.solids, c.ignore)) continue;
    best = c; score = a;
  }
  return best && { verb: best.verb, target: best.target };
}
const blocked = (g: Game, id: LockerId) => {
  const t = g.state.teacher, l = lockers[id].stand;
  return t.mode !== 'defeated' && t.mode !== 'absent' && Math.hypot(t.pos.x - l.x, t.pos.z - l.z) < 0.95;
};

export function usePrompt(g: Game) {
  const p = g.state.player, prompt = promptFor(g);
  if (!prompt || prompt.target === 'blocked') return;
  const id = prompt.target;
  if (p.hidden) {
    const l = lockers[p.hidden];
    p.pos = { ...l.stand }; p.hidden = null; p.hiddenT = 0; p.strideAcc = 0;
    emit(g, { type: 'locker', id: l.id, action: 'exit', witnessed: false });
    latch(g);
  } else if (id in lockers) {
    const l = lockers[id as LockerId];
    const seen = sees(g); // evaluated at this instant, before the door closes
    p.hidden = l.id; p.hiddenT = 0; p.pos = { ...l.inside }; p.yaw = l.face; p.pitch = 0; p.speed = 0; p.sprinting = false; p.crouched = false;
    if (p.light) { p.light = false; emit(g, { type: 'flashlight', on: false }); }
    emit(g, { type: 'locker', id: l.id, action: 'enter', witnessed: seen });
    if (seen) { witness(g, l.id); scanOffence(g); }
    else { latch(g); if (l.room === 'library' && !g.state.facts.has('lessonDone')) startLesson(g); }
  } else if (id === 'recorder') {
    emit(g, { type: 'recorder' });
    say(g, 'recorderHere', T3.recorder);
    if (addFact(g, 'powered')) g.state.scan = { phase: 'idle', t: 0, next: T.scan.first, clueSent: false };
  } else if (id === 'caster') { if (addFact(g, 'hasEcho')) { p.weapon = 'echo'; p.echoCooldown = 0; } }
  else if (id === 'driver') { if (addFact(g, 'hasPulse')) { p.weapon = 'pulse'; p.pulseCharges = T.pulse.charges; } }
}
function latch(g: Game) { hear(g, g.state.player.pos, T.noise.latch, 'latch'); scanOffence(g); }
