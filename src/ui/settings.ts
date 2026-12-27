export type Quality = 'low' | 'standard' | 'high';
export interface Settings {
  sensitivity: number; brightness: number; volume: number;
  invertY: boolean; captions: boolean; reducedMotion: boolean; reducedFlash: boolean; dragLook: boolean; showFps: boolean;
  /** full: card, markers and floor arrows. subtle: small card, marker only at first. off: a slip that fades. Tab always shows everything. */
  objectiveHelp: 'full' | 'subtle' | 'off';
  /** auto picks a preset from the graphics card, then steps down if frames run long. */
  graphics: 'auto' | Quality;
}
const prefersCalm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const defaultSettings = (): Settings => ({
  sensitivity: 1, brightness: 1, volume: 0.8, invertY: false, captions: true,
  reducedMotion: prefersCalm(), reducedFlash: prefersCalm(), dragLook: false, showFps: false, objectiveHelp: 'full', graphics: 'auto'
});
/** Accepts anything (parsed JSON, null, junk) and returns usable settings. */
export function parseSettings(raw: unknown): Settings {
  const d = defaultSettings(), r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const num = (k: 'sensitivity' | 'brightness' | 'volume', lo: number, hi: number) => {
    const v = r[k]; return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d[k];
  };
  const flag = (k: 'invertY' | 'captions' | 'reducedMotion' | 'reducedFlash' | 'dragLook' | 'showFps') => typeof r[k] === 'boolean' ? r[k] as boolean : d[k];
  return {
    sensitivity: num('sensitivity', 0.2, 3), brightness: num('brightness', 0.6, 1.8), volume: num('volume', 0, 1),
    invertY: flag('invertY'), captions: flag('captions'), reducedMotion: flag('reducedMotion'), reducedFlash: flag('reducedFlash'),
    dragLook: flag('dragLook'), showFps: flag('showFps'),
    objectiveHelp: (['full', 'subtle', 'off'] as const).find(q => q === r.objectiveHelp) ?? d.objectiveHelp,
    graphics: (['auto', 'low', 'standard', 'high'] as const).find(q => q === r.graphics) ?? d.graphics
  };
}
