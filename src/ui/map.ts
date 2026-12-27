import { isOpen, openings, roomList } from '../world/level.ts';
import type { Goal } from '../game/goals.ts';
import type { Fact, RoomId, State } from '../game/types.ts';

const NAMES: Record<RoomId, string> = { class104: 'Room 104', west: 'West hall', library: 'Library', av: 'A/V booth', cross: 'Cross hall', east: 'East hall', science: 'Science', gym: 'Gym', exit: 'Exit' };
/** Why a door is shut, and what opens it. */
const SHUT: Partial<Record<Fact, [mark: string, why: string]>> = {
  lessonDone: ['x', 'Locked'], powered: ['p', 'Needs power. Turn it on in the A/V booth'], lockBroken: ['a', 'Alien lock. Break it from inside Science'], defeated: ['r', 'Held shut by the rings']
};
const glyph = (k: string, x: number, y: number) => {
  const d = { x: 'M-.45-.45.45.45M.45-.45-.45.45', p: 'M.2-.75-.35.1H.35L-.2.75', a: 'M0-.65V.65M-.6-.3.6.3M.6-.3-.6.3', r: 'M.5 0a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0' }[k];
  return `<g transform="translate(${x} ${y})"><circle r="1.05" class="tagbg"/><path d="${d}" class="tagfg"/></g>`;
};
/** A hand-drawn plan of the rooms found so far, with the goal, the way there and what is locked. Static strings only, so building SVG text is safe. */
export function mapSvg(s: State, goal?: Goal): string {
  const seen = s.player.visited, out: string[] = [], names: string[] = [], tags: string[] = [], why = new Map<string, string>(), aim = goal?.target?.room;
  for (const r of roomList) {
    const known = seen.has(r.id); if (!known && r.id !== aim) continue;
    const w = r.x1 - r.x0, h = r.z1 - r.z0, tall = h > w * 1.6, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2 + (r.id === aim && !tall ? h * 0.24 : 0);
    out.push(`<rect x="${r.x0}" y="${r.z0}" width="${w}" height="${h}" class="${r.id === s.player.room ? 'room now' : known ? 'room' : 'room faint'}"/>`);
    names.push(`<text x="${cx}" y="${cz}" ${tall ? `transform="rotate(-90 ${cx} ${cz})"` : ''}>${r.id === 'av' ? `<tspan x="${cx}" dy="-.35em">A/V</tspan><tspan x="${cx}" dy="1.1em">booth</tspan>` : NAMES[r.id]}</text>`);
  }
  for (const o of openings) {
    if (!seen.has(o.a) && !seen.has(o.b)) continue;
    const l = o.w / 2, open = isOpen(o, s.facts);
    const [x1, y1, x2, y2] = o.axis === 'x' ? [o.x, o.z - l, o.x, o.z + l] : [o.x - l, o.z, o.x + l, o.z];
    out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${open ? 'gap' : 'shut'}"/>`);
    const k = !open && o.flag && SHUT[o.flag]; if (k) { tags.push(glyph(k[0], o.x, o.z)); why.set(k[0], k[1]); }
  }
  const p = s.player, deg = -p.yaw * 180 / Math.PI;
  if (goal?.route.length) {
    out.push(`<path d="M${[p.pos, ...goal.route].map(q => `${q.x.toFixed(1)} ${q.z.toFixed(1)}`).join('L')}" class="way"/>`);
    for (const id of goal.id === 'lockBroken' ? (['anchorA', 'anchorB', 'anchorC'] as const) : []) if (s.broken.has(id)) out.push(`<path d="M-.6-.6.6.6M.6-.6-.6.6" class="shut" transform="translate(${{ anchorA: 11, anchorB: 21, anchorC: 31 }[id]} ${{ anchorA: 32, anchorB: 25.5, anchorC: 36 }[id]})"/>`);
    const e = goal.route[goal.route.length - 1];
    tags.push(`<path d="M0-1.5.44-.46 1.43-.46.62.18.93 1.21 0 .6-.93 1.21-.62.18-1.43-.46-.44-.46Z" class="star" transform="translate(${e.x} ${e.z})"/>`);
  }
  out.push(...names, ...tags, `<path d="M0-1.3L.9 1 0 .5-.9 1Z" class="you" transform="translate(${p.pos.x} ${p.pos.z}) rotate(${deg})"/>`);
  const box = seen.has('gym') || aim === 'gym' || aim === 'exit' ? 46 : 26;
  const key = [goal?.target ? `<li><svg viewBox="-1.7 -1.7 3.4 3.4"><path d="M0-1.5.44-.46 1.43-.46.62.18.93 1.21 0 .6-.93 1.21-.62.18-1.43-.46-.44-.46Z" class="star"/></svg>${goal.target.label}, ${NAMES[goal.target.room]}</li>` : '',
    ...[...why].map(([k, t]) => `<li><svg viewBox="-1.2 -1.2 2.4 2.4">${glyph(k, 0, 0)}</svg>${t}</li>`)].join('');
  return `<svg class="plan" viewBox="-1 -1 38 ${box}" role="img" aria-label="Map of the rooms you have found. You are in ${NAMES[p.room]}.">${out.join('')}</svg><ul>${key}</ul>`;
}
export const roomName = (r: RoomId) => NAMES[r];
