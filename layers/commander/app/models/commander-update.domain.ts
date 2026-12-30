import type { CommanderModuleType } from './commander-device.domain';
import type { CommanderRefusal } from './commander-profile.domain';

/** One signed image from an update file. The device checks the signature. */
export type CommanderFirmware = {
  type: CommanderModuleType;
  /** As text, for example `1.2.0`. */
  version: string;
  /** After this version the device takes nothing older than that one. Part of what is signed. */
  oldest: string;
  signature: Uint8Array<ArrayBuffer>;
  content: Uint8Array<ArrayBuffer>;
};

/** A text in the languages of the device. */
export type CommanderText = { pl: string; en: string };

/** What a version brings, from the update file. Signed like an image, and the device shows it only with that signature. */
export type CommanderRelease = {
  version: string;
  /** After this version the device goes back no further than to that one. */
  oldest: string;
  notes: { title: CommanderText; text: CommanderText }[];
  signature: Uint8Array<ArrayBuffer>;
  content: Uint8Array<ArrayBuffer>;
};

export type CommanderUpdateFile = {
  firmwares: CommanderFirmware[];
  /** `null`: the file has no list of changes. */
  release: CommanderRelease | null;
};

/** An update that waits for a yes on the screen of the device. */
export type CommanderOffer = {
  version: string;
  /** How long the whole update takes, about. */
  seconds: number;
  /** How many modules it is for. */
  modules: number;
  /** Who has the file, as the person knows it. */
  host: string;
};

export type CommanderOfferAnswer = { version: string; accepted: boolean };

export type CommanderUpdateState = 'waiting' | 'writing' | 'restarting' | 'done' | 'rolled-back' | 'failed';

/** What the device says about one module. */
export type CommanderUpdateStatus = {
  uid: string;
  state: CommanderUpdateState;
  percent: number;
  version: string;
};

/** One module of an update that runs. */
export type CommanderUpdateStep = {
  uid: string;
  type: CommanderModuleType;
  /** It sits in a bay, so its image goes over the slow bus. */
  inBay: boolean;
  from: string;
  to: string;
  state: CommanderUpdateState;
  percent: number;
  /** Why it failed, when that is known. */
  reason: CommanderRefusal | null;
};

/** One module before an update, against the file. */
export type CommanderUpdateChoice = {
  uid: string;
  type: CommanderModuleType;
  inBay: boolean;
  from: string;
  /** `null`: the file has nothing for it. */
  to: string | null;
  relation: 'newer' | 'same' | 'older' | 'missing';
};

export const isOver = ({ state }: Pick<CommanderUpdateStep, 'state'>): boolean =>
  state === 'done' || state === 'rolled-back' || state === 'failed';
