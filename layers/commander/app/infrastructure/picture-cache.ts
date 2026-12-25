import type { CommanderPicture } from '../models/commander-picture.domain';

const DATABASE = 'moonbase-commander';
const STORE = 'pictures';

const openDatabase = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
  });

const run = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(database.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
    });
  } finally {
    database.close();
  }
};

/**
 * Pictures made in this browser. The device tells only their names and never sends them back, so
 * Studio keeps them to show them, and to send them to another set.
 */
export const pictureCache = {
  read: (id: string): Promise<CommanderPicture | undefined> => run('readonly', (store) => store.get(id)),
  write: async (picture: CommanderPicture): Promise<void> => {
    await run('readwrite', (store) => store.put(picture));
  },
};
