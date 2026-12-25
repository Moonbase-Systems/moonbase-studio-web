import type { CommanderStorage } from './commander-picture.domain';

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

export type CommanderModule = {
  uid: string;
  type: CommanderModuleType;
  state: CommanderModuleState;
  /** Side of `core`. `null` for `core` itself. */
  edge: 'left' | 'right' | null;
  /** Place from `core`, counted from 1. */
  position: number;
  /** The bay the module sits in. */
  bay: { uid: string; slot: number } | null;
  firmware: string;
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
};

export type CommanderTheme = 'dark' | 'light' | 'host';

/** The settings the device keeps itself. */
export type CommanderSettings = {
  name: string;
  /** `host`: the theme of Studio. */
  theme: CommanderTheme;
  language: 'pl' | 'en';
  brightnessPercent: number;
  /** The light sensor corrects the brightness. */
  brightnessAuto: boolean;
  sounds: boolean;
  /** Charges the deck to 100 % instead of the limit that saves the cell. */
  deckFullCharge: boolean;
  deckSleepMinutes: number;
  rawMeasurements: boolean;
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
  modules: CommanderModule[];
  chainBroken: boolean;
  profiles: CommanderProfileInfo[];
  activeProfileId: number | null;
  power: CommanderPower | null;
  /** `null` until the device has told them. */
  settings: CommanderSettings | null;
  /** The pictures in the memory of the deck. `null` until it has listed them. */
  storage: CommanderStorage | null;
  /** The page of keys each deck shows now, by the UID of the deck. */
  keyPages: Record<string, { page: number; visible: boolean }>;
};

export type CommanderControlEvent =
  | { type: 'key'; control: CommanderControl; page: number; phase: 'down' | 'held' | 'up' }
  | { type: 'encoder'; control: CommanderControl; delta: number; pressed: boolean }
  /** `position` is 0 to 1. */
  | { type: 'fader'; control: CommanderControl; position: number; touched: boolean };
