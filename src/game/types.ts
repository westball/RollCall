/** Shared contract between the simulation (owner of all gameplay state) and view, audio and UI (readers). */
export type Vec2 = { x: number; z: number };
export type Vec3 = { x: number; y: number; z: number };

export const FACTS = ['revealed', 'lessonDone', 'powered', 'hasEcho', 'caseOpen', 'hasPulse', 'lockBroken', 'defeated', 'escaped'] as const;
export type Fact = (typeof FACTS)[number];
export type AnchorId = 'anchorA' | 'anchorB' | 'anchorC';
export const ANCHORS: AnchorId[] = ['anchorA', 'anchorB', 'anchorC'];
export type LockerId = 'lockerA' | 'lockerB' | 'lockerWest' | 'lockerEast';
export const LOCKERS: LockerId[] = ['lockerA', 'lockerB', 'lockerWest', 'lockerEast'];
export type RoomId = 'class104' | 'west' | 'library' | 'av' | 'cross' | 'east' | 'science' | 'gym' | 'exit';
export type Weapon = 'echo' | 'pulse';

/** Sampled once per simulation tick. Yaw 0 faces -Z (north); positive yaw turns LEFT (three.js camera convention:
 *  camera.rotation.order='YXZ', rotation.y=yaw, rotation.x=pitch). Forward = (-sin yaw, 0, -cos yaw).
 *  Edge fields are true for exactly one tick per press. */
export interface Input {
  moveX: number; // -1 left .. 1 right
  moveZ: number; // -1 back .. 1 forward
  yaw: number; pitch: number;
  sprint: boolean;
  crouchEdge: boolean; useEdge: boolean; fireEdge: boolean; lightEdge: boolean;
  select: Weapon | null; // edge
}

export type TeacherMode = 'attendance' | 'emerging' | 'lesson' | 'patrol' | 'investigate' | 'search' | 'chase' | 'inspect' | 'stunned' | 'defeated' | 'absent';

export interface Evidence { pos: Vec2; tick: number; source: 'sight' | 'steps' | 'latch' | 'echo' | 'scan' | 'anchor'; locker: LockerId | null }

/** Attendance steps, in order. 'done' once revealed. */
export type IntroStep = 'taps' | 'kitHere' | 'juneHere' | 'yourTurn' | 'samHere' | 'fourthRow' | 'imitation' | 'whisper' | 'shadow' | 'turn' | 'door' | 'done';

export interface State {
  tick: number; seed: number; rng: number;
  phase: 'intro' | 'play' | 'captured' | 'complete';
  /** t = seconds in the step. In 'shadow' t runs from -4 up to 0 while waiting for the player to look at the board; the unfold plays from t = 0 to 2.5. */
  intro: { step: IntroStep; t: number };
  facts: Set<Fact>; broken: Set<AnchorId>;
  captures: number; captureCause: string; captureT: number;
  /** consecutive captures before lessonDone; >=2 enables the assist (4s->6s head start, brighter route) */
  openingFails: number; assist: boolean;
  grace: number; // seconds of post-restore safety remaining
  player: {
    pos: Vec2; yaw: number; pitch: number; eye: number; // eye = current smoothed eye height
    seated: boolean; crouched: boolean; speed: number; stamina: number /* 0..1 */; staminaWait: number; sprinting: boolean;
    light: boolean; hidden: LockerId | null; hiddenT: number; strideAcc: number;
    room: RoomId; visited: Set<RoomId>;
    weapon: Weapon | null; echoCooldown: number; pulseCharges: number; pulseRecharge: number; pulseGap: number;
  };
  teacher: {
    pos: Vec2; yaw: number; // same yaw convention as the player
    speed: number; mode: TeacherMode; t: number; // seconds in the current mode
    travelled: number; // metres walked, drives the walk cycle
    recog: number; // 0..1 recognition
    evidence: Evidence | null; path: Vec2[]; reach: number; // reach: 0 = none, else seconds elapsed of the grab
    immune: number; inspecting: LockerId | null; room: RoomId; canSee: boolean;
    /** first-hide choreography: 'walk' to the aisle, 'book' hand reaches down, 'call' says "Sam?", 'leave' */
    lesson: 'walk' | 'book' | 'call' | 'leave' | null; lessonT: number;
  };
  scan: { phase: 'off' | 'idle' | 'warning' | 'listen'; t: number; next: number; clueSent: boolean };
  decoy: { pos: Vec3; t: number } | null; // t = seconds left
  anchors: Record<AnchorId, { open: number }>; // seconds left exposed
}

export type Speaker = 'kit' | 'june' | 'sam' | 'vale' | 'pa';
/** Every one-shot thing the view, audio or UI may react to. `at` is a world position for spatial sound and caption arrows. */
export type EventBody =
  | { type: 'line'; line: string; at?: Vec3 } // line = key of LINES in content/text.ts
  | { type: 'taps'; at: Vec3 } // two taps, a pause, two taps... friend signal
  | { type: 'introStep'; step: IntroStep }
  | { type: 'chairFall' } | { type: 'friendsRun' } | { type: 'friendsSealed' }
  | { type: 'fact'; fact: Fact }
  | { type: 'step'; who: 'player' | 'teacher'; at: Vec3; gait: 'crouch' | 'walk' | 'sprint' }
  | { type: 'locker'; id: LockerId; action: 'enter' | 'exit'; witnessed: boolean }
  | { type: 'lockerHandle'; id: LockerId } // inspection telegraph starts
  | { type: 'lockerEmpty'; id: LockerId }
  | { type: 'bookFixed' } | { type: 'bell' } | { type: 'noteOut'; at: Vec3 }
  | { type: 'teacherMode'; mode: TeacherMode }
  | { type: 'reach' } | { type: 'captured'; cause: string }
  | { type: 'recorder' }
  | { type: 'scan'; phase: 'warning' | 'listen' | 'end' } | { type: 'scanClue'; at: Vec3 }
  | { type: 'echo'; from: Vec3; to: Vec3; hit: 'surface' | 'receiver' | 'anchor' | 'alien' | 'none' }
  | { type: 'pulse'; from: Vec3; to: Vec3; hit: 'surface' | 'alien' | 'immune' | 'lock' | 'core' | 'closed' | 'none' }
  | { type: 'emptyClick'; weapon: Weapon }
  | { type: 'anchorOpen'; id: AnchorId } | { type: 'anchorClose'; id: AnchorId } | { type: 'anchorBreak'; id: AnchorId }
  | { type: 'flashlight'; on: boolean }
  | { type: 'friendWindow'; who: 'kit' | 'june' } // brief silhouette at an outside window
  | { type: 'checkpoint'; name: string }
  | { type: 'restored' };
/** seq is unique per event. (It is not called id: lockers and anchors use that.) */
export type GameEvent = EventBody & { seq: number; tick: number };

/** What the crosshair is on; computed each tick by the simulation. */
export interface Prompt { verb: string; target: string }
