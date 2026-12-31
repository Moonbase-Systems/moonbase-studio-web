import type { CommanderLock, CommanderPairing } from './commander-access.domain';
import type { CommanderStorage } from './commander-picture.domain';
import type { CommanderLog, CommanderVersions } from './commander-versions.domain';

/** A physical control as Studio names it. The UID belongs to the module, so a control keeps its mapping in any place of the row. */
export type CommanderControl = {
  moduleUid: string;
  kind: 'key' | 'encoder' | 'fader';
  index: number;
};

/** One text for a control, as a key of maps. */
export const controlKey = ({ moduleUid, kind, index }: CommanderControl): string => `${moduleUid}/${kind}/${index}`;

export type CommanderModuleType =
  | 'core'
  | 'deck'
  | 'strip-master'
  | 'strip-channel'
  | 'encoder-deck'
  | 'bay'
  | 'unknown';

export type CommanderModuleState =
  | 'starting'
  | 'ready'
  | 'limited'
  | 'updating'
  | 'incompatible'
  | 'over-limit'
  | 'fault'
  | 'unknown';

export type CommanderFault =
  | 'fader-missing'
  | 'fader-version'
  | 'fader-stall'
  | 'bus-errors'
  | 'bay-fuse'
  | 'address-conflict';

export type CommanderModule = {
  uid: string;
  type: CommanderModuleType;
  state: CommanderModuleState;
  /** What the module or `core` found wrong. A module with a fault can still work. */
  fault: CommanderFault | null;
  /** Side of `core`. `null` for `core` itself. */
  edge: 'left' | 'right' | null;
  /** Place from `core`, counted from 1. */
  position: number;
  /** The bay the module sits in. */
  bay: { uid: string; slot: number } | null;
  firmware: string;
  /** Revision of the board. 0: the module has not said it. */
  board: number;
  keys: number;
  encoders: number;
  faders: number;
};

export type CommanderProfileInfo = { id: number; name: string; revision: number };

export type CommanderPower = {
  state: 'full' | 'limited' | 'pd-required' | 'pd-too-weak' | 'unknown';
  watts: number;
  /** The supply the set needs, when the present one is too weak. */
  neededWatts: number | null;
  /** Sides of `core` without power although there is a supply. */
  cutEdges: ('left' | 'right')[];
};

/** Why `core` has cut a side off. It says so without the side. */
export type CommanderEdgeFault = 'overcurrent' | 'bus-stuck';

export type CommanderTheme = 'dark' | 'light' | 'host';

/** The light of the deck's keys while it has no host and nobody uses it. */
export type CommanderDeckIdle = 'dark' | 'dim' | 'bright';

/** What the screen of `core` shows while the device starts. */
export type CommanderStartStyle = 'default' | 'sunrise' | 'telemetry';
/** What the deck shows then. `as-core`: what goes with the style of `core`. */
export type CommanderDeckStart = 'as-core' | 'sign' | 'wordmark' | 'tests';
export type CommanderStartSound = 'off' | 'signal' | 'pulse' | 'orbit';
export type CommanderDemoContent = 'show' | 'playground' | 'guide' | 'session';
export type CommanderDemoScene = 'breath' | 'wave' | 'mirror' | 'chase' | 'mix';
/** What the other faders do in the playground while a hand moves one. */
export type CommanderDemoFaders = 'follow' | 'mirror' | 'free';
/** Leads the demo that plays: a scene of the show, the faders of the playground, the next step of the guide, or from the show to the playground. */
export type CommanderDemoControl =
  | { scene: CommanderDemoScene }
  | { faders: CommanderDemoFaders }
  | { next: true }
  | { play: true };

/** What a device can do beyond its first messages. An older firmware ignores them in silence, so they are not offered to it. */
export type CommanderFeature = 'reset-decks' | 'go-back' | 'tour-start' | 'lock-change' | 'demo-control' | 'lock-code';

/** What the device says about its demo. The shop mode is apart: it stays while a stream holds the content back. */
export type CommanderDemo = {
  /** `null`: no demo plays. */
  content: CommanderDemoContent | null;
  /** Of the show. */
  scene: CommanderDemoScene | null;
  /** Of the guide, from 1. */
  step: number | null;
  /** Of the playground. */
  faders: CommanderDemoFaders | null;
  sound: boolean;
  /** The way out of the shop mode. It is set on the device only, and the shop mode needs it. */
  shopCodeSet: boolean;
};

export type CommanderDemoStart = { content: CommanderDemoContent; sound: boolean; shopMode: boolean };

/** The settings of the start and the demo. `null`: the firmware does not have this one yet. */
export type CommanderStartSettings = {
  startStyle: CommanderStartStyle | null;
  deckStart: CommanderDeckStart | null;
  /** The faders go up and down once, with full power only. */
  faderSweep: boolean | null;
  /** The device plays a sound that is written here. */
  startSound: CommanderStartSound | null;
  reduceMotion: boolean | null;
  /** The tour of the first start and of new kinds of modules. */
  hints: boolean | null;
  /** What the keys of the device start. */
  demoContent: CommanderDemoContent | null;
  /** The speaker takes part in the demo. */
  demoSound: boolean | null;
};

/** `briefly`: for some seconds after they have changed. */
export type CommanderKeyCaptions = 'always' | 'briefly' | 'never';

/** The settings the device keeps itself. */
export type CommanderSettings = CommanderStartSettings & {
  name: string;
  /** `host`: the theme of Studio. */
  theme: CommanderTheme;
  language: 'pl' | 'en';
  brightnessPercent: number;
  /** The light sensor corrects the brightness. */
  brightnessAuto: boolean;
  /** Percent, for the automatic brightness. `null`: the firmware does not have it yet. */
  brightnessSensitivity: number | null;
  /** Whether the 7 inch screen shows the labels of the keys above it. `null`: the firmware does not have it yet. */
  keyCaptions: CommanderKeyCaptions | null;
  sounds: boolean;
  /** Charges the deck to 100 % instead of the limit that saves the cell. */
  deckFullCharge: boolean;
  deckSleepMinutes: number;
  deckIdle: CommanderDeckIdle;
  /** 0: at once. */
  deckIdleMinutes: number;
  /** What the deck shows next to the state of its cell. */
  deckShowsPercent: boolean;
  deckShowsTime: boolean;
  deckShowsSpeed: boolean;
  rawMeasurements: boolean;
};

/** What a reset to the factory state erases. The programs and the serial number always stay. */
export type CommanderResetScope = {
  settings: boolean;
  /** All except the one of the factory. */
  profiles: boolean;
  /** With the code of the shop mode. The lock of the device stays. */
  pairings: boolean;
  /** The same in every deck that sits in a bay. They go first, and the device waits up to 10 s for them. */
  decks?: boolean;
};

/** The settings to write. The others stay as they are. */
export type CommanderSettingsChange = {
  [Name in keyof CommanderSettings]?: NonNullable<CommanderSettings[Name]>;
};

/** One look at the link, taken on request. */
export type CommanderDiagnostics = {
  /** There and back. */
  latencyMs: number;
  uptimeSeconds: number;
  crcErrors: number;
  modules: { uid: string; frames: number; crcErrors: number; retries: number }[];
};

/** What the device has told about itself. Session state, never in the project document (ADR-010). */
export type CommanderDevice = {
  uid: string;
  name: string;
  firmware: string;
  /** Major version of the protocol. */
  protocol: number;
  features: CommanderFeature[];
  modules: CommanderModule[];
  chainBroken: boolean;
  profiles: CommanderProfileInfo[];
  activeProfileId: number | null;
  power: CommanderPower | null;
  /** The last one. It counts while an edge is cut. */
  edgeFault: CommanderEdgeFault | null;
  /** `null` until the device has told them. */
  settings: CommanderSettings | null;
  /** The pictures in the memory of the deck. `null` until it has listed them. */
  storage: CommanderStorage | null;
  /** The page of keys each deck shows now, by the UID of the deck. */
  keyPages: Record<string, { page: number; visible: boolean }>;
  /** `null` until the device has told them. A firmware from before this message never does. */
  versions: CommanderVersions | null;
  /** `null` until Studio has asked for it. */
  log: CommanderLog | null;
  lock: CommanderLock;
  /** `null`: the firmware has no demo yet. */
  demo: CommanderDemo | null;
  /** Nothing on the device can be changed until the shop mode ends. */
  shopMode: boolean;
  /** The apps it is paired with. `null` until it has told them. */
  pairings: CommanderPairing[] | null;
  /** The charge of the cell in percent, by the UID of the deck. */
  batteries: Record<string, number>;
  /** The step of the tutorial that runs on the device. No stream and no recording may start from its controls then. */
  tour: CommanderTour | null;
};

/** What a step of the tutorial teaches. The `live` ones happen in a project of Studio. */
export type CommanderTourTopic = 'live-scene' | 'live-mix' | 'live-output' | 'device';

export type CommanderTour = {
  topic: CommanderTourTopic;
  /** Place in the tutorial, from 1. */
  step: number;
  steps: number;
};

/** The device waits for its PIN or pattern, and takes no changes from this Studio. */
export const isClosed = ({ lock }: Pick<CommanderDevice, 'lock'>): boolean => lock.locked && !lock.trusted;

/** It asks on its own screen for the code of its open lock before a reset, the way back and the end of a pairing. */
export const asksForCode = ({
  features,
  lock,
  shopMode,
}: Pick<CommanderDevice, 'features' | 'lock' | 'shopMode'>): boolean =>
  features.includes('lock-code') && lock.kind !== null && !lock.locked && !lock.trusted && !shopMode;

/** The device plays with its controls itself: Studio hears nothing from them, and is told what they show. */
export const playsAlone = ({ demo }: Pick<CommanderDevice, 'demo'>): boolean =>
  demo !== null && demo.content !== null && demo.content !== 'session';

/** The show and the playground move other modules. The bay has nothing to move. */
export const hasModuleToPlay = ({ modules }: Pick<CommanderDevice, 'modules'>): boolean =>
  modules.some(({ type }) => type !== 'core' && type !== 'bay');

/** The faders that can be calibrated now. Without power for the motors the device takes the command and does nothing. */
export const fadersToCalibrate = ({ modules, power }: CommanderDevice): CommanderModule[] =>
  power?.state === 'pd-required' || power?.state === 'pd-too-weak'
    ? []
    : modules.filter(
        ({ faders, state, fault, edge }) =>
          faders > 0 && (state === 'ready' || fault === 'fader-stall') && !(edge && power?.cutEdges.includes(edge)),
      );

/** Something on the desk needs a hand. */
export const needsAttention = ({ modules, chainBroken, power }: CommanderDevice): boolean =>
  chainBroken ||
  modules.some(({ state, fault }) => fault !== null || ['fault', 'incompatible', 'over-limit'].includes(state)) ||
  (power !== null && (power.cutEdges.length > 0 || power.state === 'pd-required' || power.state === 'pd-too-weak'));

export type CommanderControlEvent =
  | { type: 'key'; control: CommanderControl; page: number; phase: 'down' | 'held' | 'up' }
  | { type: 'encoder'; control: CommanderControl; delta: number; pressed: boolean }
  /** `position` is 0 to 1. */
  | { type: 'fader'; control: CommanderControl; position: number; touched: boolean };
