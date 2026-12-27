import type { CommanderOwnership } from '../ports/commander-ownership';

const LOCK = 'moonbase-commander';

/** Web Locks: the browser frees the lock of a closed or crashed tab by itself. */
export const createWebLockOwnership = (locks: LockManager): CommanderOwnership => {
  let letGo: (() => void) | null = null;

  const release = () => {
    letGo?.();
    letGo = null;
  };

  return {
    claim: ({ take, onTaken }) => {
      release();
      return new Promise<boolean>((answer, refuse) => {
        let held = false;
        locks
          .request(LOCK, take ? { steal: true } : { ifAvailable: true }, (lock) => {
            if (!lock) {
              answer(false);
              return;
            }
            held = true;
            return new Promise<void>((resolve) => {
              letGo = resolve;
              answer(true);
            });
          })
          .catch((error: unknown) => {
            // A stolen lock rejects the request of the tab that had it.
            if (held) {
              letGo = null;
              onTaken();
            } else {
              refuse(error);
            }
          });
      });
    },
    release,
  };
};
