/** Echo Caster and Pulse Driver: one ray each against the same solids everything else uses. */
import { T, TICK } from '../content/tuning.ts';
import { anchorPos, ANCHOR_R, roomList, T3 } from '../world/level.ts';
import { firstBox, segCylinder, segSphere } from '../world/rays.ts';
import { ANCHORS, type AnchorId, type Vec3 } from '../game/types.ts';
import { addFact, breakAnchor, emit, say } from '../game/story.ts';
import { hear, lookAt, lure, setMode, scanOffence } from './teacher.ts';
import type { Game } from '../game/step.ts';

const RECEIVER_R = 0.4, LOCK_R = 0.4;
export type Target = { t: number; kind: 'surface' | 'alien' | 'receiver' | 'lock' } | { t: number; kind: 'anchor'; id: AnchorId };

export const eyeOf = (g: Game): Vec3 => ({ x: g.state.player.pos.x, y: g.state.player.eye, z: g.state.player.pos.z });
export const aimOf = (yaw: number, pitch: number): Vec3 => ({ x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });

/** What a shot fired this instant would hit. Reads only. */
export function trace(g: Game, range: number): { from: Vec3; to: Vec3; hit: Target | null } {
  const s = g.state, from = eyeOf(g), d = aimOf(s.player.yaw, s.player.pitch);
  const end = { x: from.x + d.x * range, y: from.y + d.y * range, z: from.z + d.z * range };
  let hit: Target | null = null;
  const offer = (h: Target) => { if (!hit || h.t < hit.t) hit = h; };
  const b = firstBox(from, end, g.world.solids);
  if (b) offer({ t: b.t, kind: 'surface' });
  if (d.y < 0) { const t = from.y / (-d.y * range); if (t <= 1) offer({ t, kind: 'surface' }); }
  if (d.y > 0) {
    const h = roomList.find(r => r.id === s.player.room)?.h ?? 3.4, t = (h - from.y) / (d.y * range);
    if (t <= 1) offer({ t, kind: 'surface' });
  }
  const sph = (c: Vec3, r: number) => segSphere(from, end, c, r);
  if (s.player.room === 'science') { // both devices are mounted on the room's inner side
    const r = sph(T3.receiver, RECEIVER_R); if (r !== null) offer({ t: r, kind: 'receiver' });
    const l = sph(T3.lock, LOCK_R); if (l !== null && !s.facts.has('lockBroken')) offer({ t: l, kind: 'lock' });
  }
  if (s.facts.has('lockBroken')) for (const id of ANCHORS) {
    if (s.broken.has(id)) continue;
    const t = sph(anchorPos[id], ANCHOR_R); if (t !== null) offer({ t, kind: 'anchor', id });
  }
  if (!['defeated', 'absent', 'attendance'].includes(s.teacher.mode)) {
    const t = segCylinder(from, end, s.teacher.pos, T.teacher.bodyRadius, T.teacher.bodyHeight);
    if (t !== null) offer({ t, kind: 'alien' });
  }
  const t = (hit as Target | null)?.t ?? 1;
  return { from, to: { x: from.x + (end.x - from.x) * t, y: from.y + (end.y - from.y) * t, z: from.z + (end.z - from.z) * t }, hit };
}

export function fire(g: Game) {
  const s = g.state, p = s.player;
  if (p.weapon === 'echo') {
    if (p.echoCooldown > 0) return emit(g, { type: 'emptyClick', weapon: 'echo' });
    p.echoCooldown = T.echo.cooldown;
    const { from, to, hit } = trace(g, T.echo.range);
    const kind = !hit ? 'none' : hit.kind === 'lock' ? 'surface' : hit.kind;
    emit(g, { type: 'echo', from, to, hit: kind });
    if (kind === 'none' || kind === 'alien') return;
    s.decoy = { pos: to, t: T.echo.decoySeconds };
    say(g, 'echoHere', to);
    if (hit!.kind === 'receiver') { addFact(g, 'caseOpen'); lookAt(g, to); }
    if (hit!.kind === 'anchor') {
      const id = (hit as { id: AnchorId }).id;
      s.anchors[id].open = T.anchorOpenSeconds;
      emit(g, { type: 'anchorOpen', id });
    }
    if (s.scan.phase === 'listen') { s.scan.clueSent = true; hear(g, to, Infinity, 'echo'); } // the scan accepts the false answer
    else hear(g, to, T.noise.echo, 'echo');
  } else if (p.weapon === 'pulse') {
    if (p.pulseCharges < 1 || p.pulseGap > 0) return emit(g, { type: 'emptyClick', weapon: 'pulse' });
    p.pulseCharges--; p.pulseGap = T.pulse.gap;
    const { from, to, hit } = trace(g, T.pulse.range), k = hit?.kind;
    const open = hit?.kind === 'anchor' && s.anchors[hit.id].open > 0;
    const result = !hit ? 'none' : k === 'alien' ? (s.teacher.immune > 0 || s.teacher.mode === 'stunned' ? 'immune' : 'alien') : k === 'anchor' ? (open ? 'core' : 'closed') : k === 'lock' ? 'lock' : 'surface';
    emit(g, { type: 'pulse', from, to, hit: result });
    scanOffence(g);
    if (result === 'alien') { s.teacher.reach = 0; setMode(g, 'stunned'); }
    if (result === 'lock' && addFact(g, 'lockBroken')) lure(g, { x: 15, z: 19 }, 'anchor'); // the whole school hears it go
    if (result === 'core') breakAnchor(g, (hit as { id: AnchorId }).id);
  }
}

export function stepWeapons(g: Game) {
  const s = g.state, p = s.player;
  p.echoCooldown = Math.max(0, p.echoCooldown - TICK);
  p.pulseGap = Math.max(0, p.pulseGap - TICK);
  if (p.pulseCharges < T.pulse.charges) {
    p.pulseRecharge += TICK;
    if (p.pulseRecharge >= T.pulse.recharge) { p.pulseCharges++; p.pulseRecharge = 0; }
  } else p.pulseRecharge = 0;
  if (s.decoy && (s.decoy.t -= TICK) <= 0) s.decoy = null;
  for (const id of ANCHORS) {
    const a = s.anchors[id];
    if (a.open > 0 && (a.open -= TICK) <= 0) { a.open = 0; if (!s.broken.has(id)) emit(g, { type: 'anchorClose', id }); }
  }
}
