/** What runs in one module. `null` is what the device does not know or does not say. */
export type CommanderModuleVersion = {
  uid: string;
  /** As text, for example `1.2.0`. */
  firmware: string;
  build: CommanderBuild | null;
  /** The program in the other copy, to which the module goes back after a failed update. */
  previous: string | null;
  /** The copy that runs, from 0. For a service report only. */
  copy: number;
  /** The device takes nothing older than this. */
  oldest: string | null;
  /** `core` needs this version or a newer one. */
  needed: string | null;
  fader: { firmware: string; protocol: string } | null;
  radio: string | null;
};

export type CommanderBuild = {
  commit: string;
  /** Unix time in seconds, `null` when the device does not know it. */
  time: number | null;
  /** Built from files that differ from the commit. */
  modified: boolean;
};

export type CommanderVersions = {
  modules: CommanderModuleVersion[];
  /** When the device told them, in milliseconds. */
  readAt: number;
};

export type CommanderRestartReason =
  | 'power'
  | 'user'
  | 'update'
  | 'rollback'
  | 'fault'
  | 'watchdog'
  | 'brownout'
  | 'unknown';

export type CommanderStartTest = 'screen' | 'touch' | 'bus' | 'radio' | 'power' | 'memory' | 'software' | 'modules';

/** The log of the device, for a service report. Times are Unix seconds, `null` when the device did not know the time. */
export type CommanderLog = {
  uptimeSeconds: number;
  lastRestart: CommanderRestartReason;
  lastRestartTime: number | null;
  restartsAfterFault: number;
  lastFailedTest: CommanderStartTest | null;
  lastFailedTestTime: number | null;
  rollbacks: number;
  hardwareTestTime: number | null;
  hardwareTestWarnings: number;
};
