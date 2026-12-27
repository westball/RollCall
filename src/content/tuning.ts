/** Every number a designer might want to change. Distances in metres, times in seconds. */
export const TICK = 1 / 60;
export const T = {
  player: { radius: 0.3, eye: 1.55, crouchEye: 0.95, seatedEye: 1.2, walk: 2.6, sprint: 5.0, crouch: 1.35,
    sprintSeconds: 4, rechargeSeconds: 6, rechargeDelay: 1, reach: 1.8 },
  teacher: { radius: 0.38, eye: 1.85, patrol: 1.6, investigate: 2.2, chase: 3.8, chaseFinal: 4.1,
    coneDeg: 100, sight: 16, recognise: 0.35, recogniseLit: 0.15, captureRange: 1.15, reachSeconds: 0.55,
    searchSeconds: 8, inspectSeconds: 1.5, stunSeconds: 2.5, stunImmunity: 4, emergeSeconds: 4, bodyRadius: 0.45, bodyHeight: 2.2 },
  noise: { crouch: 1.5, walk: 5, sprint: 12, latch: 3, echo: 24, stride: 1.5 },
  scan: { minGap: 25, maxGap: 35, warning: 2, listen: 3, first: 10 },
  echo: { range: 20, cooldown: 5, decoySeconds: 3 },
  pulse: { range: 18, charges: 2, recharge: 6, gap: 0.6 },
  anchorOpenSeconds: 8,
  restoreGrace: 2
} as const;
