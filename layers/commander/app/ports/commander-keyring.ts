import type { CommanderKey } from '../models/commander-access.domain';

/** The keys of the paired Commanders, by the UID of the device. */
export type CommanderKeyring = {
  read(deviceUid: string): Promise<CommanderKey | null>;
  write(deviceUid: string, key: CommanderKey): Promise<void>;
  remove(deviceUid: string): Promise<void>;
};
