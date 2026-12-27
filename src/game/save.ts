/** Checkpoint snapshots, their validation, and storage that survives being blocked. */
import { ANCHORS, FACTS, type AnchorId, type Fact } from './types.ts';

export const CHECKPOINTS = ['door', 'library', 'av', 'science', 'gym', 'exit', 'complete'] as const;
export type Checkpoint = (typeof CHECKPOINTS)[number];
export const MAP_VERSION = 1;
export interface SaveData {
  schema: 1; mapVersion: number; checkpoint: Checkpoint; facts: Fact[]; broken: AnchorId[];
  seed: number; elapsedTicks: number; captures: number;
}
/** How many facts each checkpoint may hold. Facts are always a prefix of FACTS. */
const FACT_COUNT: Record<Checkpoint, [number, number]> = { door: [1, 1], library: [2, 2], av: [3, 3], science: [4, 6], gym: [7, 7], exit: [8, 8], complete: [9, 9] };

export function validateSave(v: unknown): { ok: true; save: SaveData } | { ok: false; reason: string } {
  const bad = (reason: string) => ({ ok: false as const, reason });
  if (!v || typeof v !== 'object') return bad('The saved run could not be read.');
  const s = v as Record<string, unknown>;
  if (s.schema !== 1) return bad('The saved run is from a different version of the game.');
  if (s.mapVersion !== MAP_VERSION) return bad('The school has changed since this run was saved.');
  if (!CHECKPOINTS.includes(s.checkpoint as Checkpoint)) return bad('The saved run has an unknown checkpoint.');
  const cp = s.checkpoint as Checkpoint, facts = s.facts, broken = s.broken;
  if (!Array.isArray(facts) || facts.length > FACTS.length || facts.some((f, i) => f !== FACTS[i])) return bad('The saved run is out of order.');
  if (facts.length < FACT_COUNT[cp][0] || facts.length > FACT_COUNT[cp][1]) return bad('The saved run does not match its checkpoint.');
  if (!Array.isArray(broken) || broken.some(a => !ANCHORS.includes(a)) || new Set(broken).size !== broken.length) return bad('The saved run has unknown anchors.');
  if (facts.length < 7 ? broken.length !== 0 : facts.length === 7 ? broken.length > 2 : broken.length !== 3) return bad('The saved anchors do not match the run.');
  const num = (n: unknown, max: number) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;
  if (!num(s.seed, 0xffffffff) || !num(s.elapsedTicks, 60 * 3600 * 1000) || !num(s.captures, 1e6)) return bad('The saved run has invalid numbers.');
  return { ok: true, save: { schema: 1, mapVersion: MAP_VERSION, checkpoint: cp, facts: [...facts], broken: [...broken], seed: s.seed as number, elapsedTicks: s.elapsedTicks as number, captures: s.captures as number } };
}

type Backend = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const RUN = 'rollcall.run.v1', SETTINGS = 'rollcall.settings.v1';
export class Store {
  /** False once storage has refused us: show "Progress available for this tab only". */
  persistent = true;
  private memory = new Map<string, string>();
  private backend: Backend | null = null;
  constructor(backend?: Backend | null) {
    try {
      this.backend = backend === undefined ? globalThis.localStorage : backend;
      if (!this.backend) throw new Error('no storage');
      this.backend.setItem('rollcall.probe', '1'); this.backend.removeItem('rollcall.probe');
    } catch { this.backend = null; this.persistent = false; }
  }
  private get(k: string): string | null {
    if (this.memory.has(k)) return this.memory.get(k)!;
    try { return this.backend?.getItem(k) ?? null; } catch { this.persistent = false; return null; }
  }
  private set(k: string, v: string) {
    try { if (!this.backend) throw new Error('no storage'); this.backend.setItem(k, v); this.memory.delete(k); }
    catch { this.persistent = false; this.memory.set(k, v); }
  }
  /** null = no run saved. */
  loadRun(): ReturnType<typeof validateSave> | null {
    const raw = this.get(RUN);
    if (raw === null) return null;
    try { return validateSave(JSON.parse(raw)); } catch { return validateSave(null); }
  }
  saveRun(s: SaveData) { this.set(RUN, JSON.stringify(s)); }
  clearRun() { this.memory.delete(RUN); try { this.backend?.removeItem(RUN); } catch { this.persistent = false; } }
  loadSettings(): unknown { try { return JSON.parse(this.get(SETTINGS) ?? 'null'); } catch { return null; } }
  saveSettings(v: unknown) { this.set(SETTINGS, JSON.stringify(v)); }
}
