import type { CommanderKey } from '../models/commander-access.domain';
import type { CommanderKeyring } from '../ports/commander-keyring';
import { createObjectDatabase } from './object-database';

type Kept = CommanderKey & { deviceUid: string };

const run = createObjectDatabase('moonbase-commander-keys', 'keys', 'deviceUid');

/**
 * The keys as `CryptoKey` objects that cannot be exported. They never go to a file, to the project or to a server:
 * another browser has to be paired by itself.
 */
export const browserKeyring: CommanderKeyring = {
  read: async (deviceUid) => {
    const kept = await run<Kept | undefined>('readonly', (store) => store.get(deviceUid));
    return kept ? { id: kept.id, key: kept.key } : null;
  },
  write: async (deviceUid, { id, key }) => {
    await run('readwrite', (store) => store.put({ deviceUid, id, key } satisfies Kept));
  },
  remove: async (deviceUid) => {
    await run('readwrite', (store) => store.delete(deviceUid));
  },
};
