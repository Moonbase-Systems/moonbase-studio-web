import { isWorkingCopy, type WorkingCopy, type WorkingCopyStore } from '../../application/working-copy';
import { openStudioDatabase, requestToPromise, WORKING_COPY_STORE_NAME } from '../indexed-db-project-backend';

const KEY = 'current';

const withStore = async <T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => Promise<T>): Promise<T> => {
  const database = await openStudioDatabase();
  try {
    const transaction = database.transaction(WORKING_COPY_STORE_NAME, mode);
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'));
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
    });
    const value = await run(transaction.objectStore(WORKING_COPY_STORE_NAME));
    await done;
    return value;
  } finally {
    database.close();
  }
};

export const createIndexedDbWorkingCopyStore = (): WorkingCopyStore => ({
  load() {
    return withStore('readonly', async (store) => {
      const value: unknown = await requestToPromise(store.get(KEY));
      return isWorkingCopy(value) ? value : null;
    });
  },
  save(copy: WorkingCopy) {
    return withStore('readwrite', async (store) => {
      await requestToPromise(store.put(copy, KEY));
    });
  },
  clear() {
    return withStore('readwrite', async (store) => {
      await requestToPromise(store.delete(KEY));
    });
  },
});
