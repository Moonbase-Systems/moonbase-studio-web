import { shallowReactive } from 'vue';

export type TourRegistry<T> = {
  /** Adds the entry, or replaces the one of that name. Returns the way to take it back. */
  register: (name: string, entry: T) => () => void;
  get: (name: string) => T | undefined;
  /** Every entry, from the one registered first. */
  all: () => T[];
};

/** Named entries other layers add. Reading one is reactive, so an entry may come later than its reader. */
export const createTourRegistry = <T extends object>(): TourRegistry<T> => {
  const entries = shallowReactive(new Map<string, T>());
  return {
    register(name, entry) {
      entries.set(name, entry);
      return () => {
        // A newer entry of the same name stays: a page that mounts before the old one is gone.
        if (entries.get(name) === entry) {
          entries.delete(name);
        }
      };
    },
    get: (name) => entries.get(name),
    all: () => [...entries.values()],
  };
};
