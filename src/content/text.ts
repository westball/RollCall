import type { Fact, Speaker } from '../game/types.ts';

/** Spoken lines. The key doubles as the voice clip name: src/assets/voice/<clip>.mp3 (clip defaults to the key). */
export const LINES: Record<string, { who: Speaker; label: string; text: string; clip?: string }> = {
  valeKit: { who: 'vale', label: 'Ms. Vale', text: 'Kit Moreno?' },
  kitHere: { who: 'kit', label: 'Kit', text: 'Here.' },
  valeJune: { who: 'vale', label: 'Ms. Vale', text: 'June Okafor?' },
  juneHere: { who: 'june', label: 'June', text: 'Here.' },
  valeSam: { who: 'vale', label: 'Ms. Vale', text: 'Sam?' },
  samHere: { who: 'sam', label: 'You', text: 'Here.' },
  imitation: { who: 'vale', label: "Your voice, from Ms. Vale", text: 'Here.', clip: 'samHere' },
  juneShadow: { who: 'june', label: 'June, whispering', text: 'Sam. Look at her shadow.' },
  kitRun: { who: 'kit', label: 'Kit', text: "That's an alien. Run!" },
  juneLibrary: { who: 'june', label: 'June', text: 'Get behind the shelves. Then hide.' },
  scanSam: { who: 'pa', label: 'PA speaker', text: 'Sam?', clip: 'valeSam' },
  aisleSam: { who: 'vale', label: 'Ms. Vale, close', text: 'Sam?', clip: 'valeSamLow' },
  echoHere: { who: 'sam', label: 'Your stolen voice', text: 'Here.', clip: 'samHere' },
  recorderHere: { who: 'sam', label: 'Your voice, on the tape', text: 'Here.', clip: 'samHere' },
  kitWindow: { who: 'kit', label: 'Kit, outside the window', text: "She's got your voice. So use it. Science!" },
  juneWindow: { who: 'june', label: 'June, outside the window', text: 'She answers to anything that answers her.' },
  kitGym: { who: 'kit', label: 'Kit, through the vent', text: 'Three rings in the gym. Make them listen, then break them.' },
  nudgeHide: { who: 'june', label: 'June, through the vent', text: 'The library, Sam. Green lockers with a brass handle.' },
  nudgeTape: { who: 'kit', label: 'Kit, through the vent', text: 'The A/V booth is at the far end of the library. Play the tape.' },
  nudgeScience: { who: 'june', label: 'June, through the vent', text: 'Follow the blue signs. Science is off the east hall.' },
  nudgeGlass: { who: 'kit', label: 'Kit, through the vent', text: 'Shoot the blue ring on the glass with the horn thing. It wants to hear you.' },
  nudgeDrawer: { who: 'june', label: 'June, through the vent', text: 'Something opened under the glass. Take it.' },
  nudgeLock: { who: 'kit', label: 'Kit, through the vent', text: 'That orange lock on the west side of Science. Hit it with the Pulse Driver.' },
  nudgeGym: { who: 'june', label: 'June, through the vent', text: 'The gym is at the south end. Red signs. Go in either side.' },
  nudgeRings: { who: 'kit', label: 'Kit, through the vent', text: 'Echo first, so the ring opens. Then Pulse, right in the orange part.' },
  nudgeExit: { who: 'june', label: 'June, by the exit', text: 'Over here! Behind the mats, under the green sign.' },
  juneEnd: { who: 'june', label: 'June', text: 'Sam! This way!' },
  valeAnger1: { who: 'vale', label: 'Ms. Vale', text: 'You are not excused.' },
  valeAnger2: { who: 'vale', label: 'Ms. Vale', text: 'Sit down, Sam.' },
  valeSpot: { who: 'vale', label: 'Ms. Vale', text: 'There you are.' },
  valeLost: { who: 'vale', label: 'Ms. Vale', text: "I'll mark you absent." }
};

export const NOTE = 'The projector recorded her. Get the copy from A/V.  - Kit';

/** Goal titles and reasons. Steps are built from the live state in game/goals.ts.
 *  {fire} becomes "left click" or "Space". Place names match the signs on the walls. */
export const GOALS = {
  start: { title: 'Answer attendance', why: 'Ms. Vale is calling names.' },
  revealed: { title: 'Hide from Ms. Vale', why: 'She has your voice. She cannot take what she cannot see.' },
  lessonDone: { title: 'Get the recording from the A/V booth', why: "Kit's note: the projector recorded her." },
  powered: { title: 'Get to the Science room', why: 'The east wing has power again. Something in Science does not belong to the school.' },
  hasEcho: { title: 'Open the glass case', why: 'The blue ring on the glass opens for anyone who answers in your voice.' },
  caseOpen: { title: 'Take the Pulse Driver', why: 'The drawer under the glass has opened.' },
  hasPulse: { title: 'Break the lock on the west door', why: 'It holds the way to the gym shut.' },
  lockBroken: { title: 'Break the three rings in the gym', why: 'The rings hold her here. Echo opens a ring. Pulse breaks it.' },
  defeated: { title: 'Leave with Kit and June', why: 'She is gone. The exit is open.' },
  escaped: { title: 'Go home', why: '' }
} satisfies Record<'start' | Fact, { title: string; why: string }>;

export const DEVICES = {
  echo: { key: '1', name: 'Echo Caster', does: 'opens and distracts' },
  pulse: { key: '2', name: 'Pulse Driver', does: 'breaks and stuns' }
} as const;

/** One-line lessons, each shown once, when it first matters. */
export const LESSONS = {
  light: 'F turns on your flashlight. Hold Tab for the map.',
  sprint: 'Sprinting is loud. She can hear it two rooms away.',
  crouch: 'She is close. Press C to crouch. It is slow and almost silent.',
  scan: 'Roll call: when the bar turns blue, stand still until it is empty. Looking around is safe.',
  stun: 'Shoot her with the Pulse Driver (2). It stops her for a moment.',
  immune: 'White ring: she cannot be stunned for four seconds. Run.',
  decoy: 'The Echo Caster also works as a decoy. She goes to where it lands.'
};

/** Shown under the crosshair when a shot could not work. */
export const WRONG = {
  closed: 'The shell is shut. Echo Caster first (1)',
  opened: 'Already open. Now the Pulse Driver (2)',
  lockEcho: 'The lock ignores Echo. Use the Pulse Driver (2)',
  glassPulse: 'The glass stops the pulse. Use the Echo Caster (1)',
  immune: 'White ring. She cannot be stunned yet'
};

/** Captions for sounds (event-driven, [bracketed] in the UI). */
export const SOUND_CAPTIONS = {
  taps: 'Two taps. Two taps. A friend.',
  bell: 'The school bell rings',
  handle: 'The handle turns',
  scanWarning: 'PA click. Roll call is about to listen',
  scanListen: 'Listening. Stay still',
  scanEnd: 'Roll call ends',
  scanClue: 'It heard you',
  steps: 'Heels on tile',
  anchorOpen: 'A shell unfolds',
  anchorClose: 'The shell seals',
  closed: 'Hollow click. The shell is still shut',
  immune: 'The pulse slides off the white ring'
};

export const CAPTURE = {
  sight: 'She saw you and closed the distance.',
  corner: 'She was closer than the corner.',
  locker: 'She saw you get in.',
  scan: 'Roll call heard you move.',
  noise: 'She followed the sound of you.',
};
