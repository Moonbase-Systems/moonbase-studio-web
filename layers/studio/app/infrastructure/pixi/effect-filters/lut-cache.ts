/**
 * One loaded table per file, shared by the elements that use it and released with the last one.
 * A file is known by its bytes, so new bytes under an asset are a new entry.
 */

export type LutCache<T> = {
  /** `null` for a file that is not a LUT or cannot be read. Each call needs one `release`. */
  acquire(file: Blob): Promise<T | null>;
  /** The table already loaded for a file, to use it without waiting a turn. */
  peek(file: Blob): T | null;
  release(file: Blob): void;
  destroy(): void;
};

type Entry<T> = { users: number; value: T | null; loading: Promise<T | null> };

export const createLutCache = <T>(
  load: (file: Blob) => Promise<T | null>,
  dispose: (value: T) => void,
): LutCache<T> => {
  const entries = new Map<Blob, Entry<T>>();

  const drop = (file: Blob, entry: Entry<T>): void => {
    entries.delete(file);
    // One still loading is disposed of when it arrives.
    if (entry.value !== null) {
      dispose(entry.value);
    }
  };

  return {
    acquire(file) {
      let entry = entries.get(file);
      if (!entry) {
        const created: Entry<T> = { users: 0, value: null, loading: Promise.resolve(null) };
        created.loading = load(file)
          .catch(() => null)
          .then((value) => {
            if (entries.get(file) !== created) {
              if (value !== null) {
                dispose(value);
              }
              return null;
            }
            created.value = value;
            return value;
          });
        entries.set(file, created);
        entry = created;
      }
      entry.users += 1;
      return entry.loading;
    },
    peek: (file) => entries.get(file)?.value ?? null,
    release(file) {
      const entry = entries.get(file);
      if (!entry) {
        return;
      }
      entry.users -= 1;
      if (entry.users <= 0) {
        drop(file, entry);
      }
    },
    destroy() {
      for (const [file, entry] of entries) {
        drop(file, entry);
      }
    },
  };
};
