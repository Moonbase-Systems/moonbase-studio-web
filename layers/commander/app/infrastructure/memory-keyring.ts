import type { CommanderKey } from '../models/commander-access.domain';
import type { CommanderKeyring } from '../ports/commander-keyring';

/** Keys that are gone with the page: for the virtual set, which forgets its pairings too. */
export const createMemoryKeyring = (): CommanderKeyring => {
  const keys = new Map<string, CommanderKey>();
  return {
    read: async (deviceUid) => keys.get(deviceUid) ?? null,
    write: async (deviceUid, key) => void keys.set(deviceUid, key),
    remove: async (deviceUid) => void keys.delete(deviceUid),
  };
};
