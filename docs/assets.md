# Assets

All runtime assets are local. Sizes are what ships before the build's base64 inlining.

| Asset | Author / source | Rights | Size |
|---|---|---|---|
| `src/assets/voice/*.mp3` (18 spoken lines, 24 kHz mono, 48 kbps) | Generated for this game by `tools/voices.py` with the Kokoro-82M v0.19 text-to-speech model (hexgrad), run through sherpa-onnx (k2-fsa). Lines are original. No real person was recorded. | Model weights Apache-2.0. Generated audio used as original project audio. | about 170 KB in total |
| Every other sound (rain, footsteps, taps, bell, devices, creature, music) | Synthesised at run time in `src/audio/audio.ts` | Original to this project | none |
| Graduate (titles) | `@fontsource/graduate` 5.3.1 | SIL Open Font License | 6 KB (latin woff2) |
| Courier Prime (attendance sheet, captions) | `@fontsource/courier-prime` 5.3.1 | SIL Open Font License | 18 KB (latin woff2) |
| Gochi Hand (handwritten notes) | `@fontsource/gochi-hand` 5.3.1 | SIL Open Font License | 19 KB (latin woff2) |

`samHere.mp3` is deliberately the only recording of Sam's answer. The imitation, the tape and the Echo Caster all replay it.

## Voice casting

| Character | Kokoro voice | Treatment |
|---|---|---|
| Sam | af_sarah | slightly raised pitch |
| June | af_sky, whisper by af_nicole | raised pitch |
| Kit | am_michael | raised pitch |
| Ms. Vale and the PA | bf_isabella | slowed and lowered. Speaker filtering is applied at run time |

Regenerate with `python tools/voices.py <kokoro-en-v0_19 folder>` (sherpa-onnx 1.12.40; the 2.x releases need a separate lexicon).
