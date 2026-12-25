import { describe, expect, it, vi } from 'vitest';

import { createWebLockOwnership } from './web-lock-ownership';

/** The part of Web Locks the ownership uses, shared by two tabs. */
const fakeLocks = (): LockManager => {
  let holder: { reject: (error: Error) => void } | null = null;
  const request = async (
    _: string,
    { steal, ifAvailable }: LockOptions,
    callback: (lock: Lock | null) => unknown,
  ): Promise<unknown> => {
    if (holder && ifAvailable) {
      return callback(null);
    }
    if (holder && steal) {
      holder.reject(new Error('AbortError'));
    }
    return new Promise((resolve, reject) => {
      const mine = { reject };
      holder = mine;
      void Promise.resolve(callback({ name: 'x', mode: 'exclusive' })).then((value) => {
        if (holder === mine) {
          holder = null;
        }
        resolve(value);
      });
    });
  };
  return { request, query: vi.fn() } as unknown as LockManager;
};

describe('ownership between tabs', () => {
  it('goes to the first tab, and to the next one after the release', async () => {
    const locks = fakeLocks();
    const [first, second] = [createWebLockOwnership(locks), createWebLockOwnership(locks)];
    const onTaken = vi.fn();
    expect(await first.claim({ take: false, onTaken })).toBe(true);
    expect(await second.claim({ take: false, onTaken })).toBe(false);
    first.release();
    await vi.waitFor(async () => expect(await second.claim({ take: false, onTaken })).toBe(true));
    expect(onTaken).not.toHaveBeenCalled();
  });

  it('tells the first tab when another one takes over', async () => {
    const locks = fakeLocks();
    const [first, second] = [createWebLockOwnership(locks), createWebLockOwnership(locks)];
    const onTaken = vi.fn();
    await first.claim({ take: false, onTaken });
    expect(await second.claim({ take: true, onTaken: vi.fn() })).toBe(true);
    await vi.waitFor(() => expect(onTaken).toHaveBeenCalledOnce());
  });
});
