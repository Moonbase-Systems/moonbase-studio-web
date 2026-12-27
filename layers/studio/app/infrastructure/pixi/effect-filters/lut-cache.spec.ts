import { describe, expect, it } from 'vitest';

import { createLutCache } from './lut-cache';

const setup = (result: string | null = 'table') => {
  const loaded: Blob[] = [];
  const disposed: string[] = [];
  const cache = createLutCache<string>(
    async (file) => {
      loaded.push(file);
      return result;
    },
    (value) => disposed.push(value),
  );
  return { cache, loaded, disposed };
};

describe('createLutCache', () => {
  it('loads a file once and releases it with the last user', async () => {
    const { cache, loaded, disposed } = setup();
    const file = new Blob(['a']);

    const [first, second] = await Promise.all([cache.acquire(file), cache.acquire(file)]);
    expect([first, second, cache.peek(file)]).toEqual(['table', 'table', 'table']);
    expect(loaded).toHaveLength(1);

    cache.release(file);
    expect(disposed).toEqual([]);
    cache.release(file);
    expect(disposed).toEqual(['table']);
    expect(cache.peek(file)).toBeNull();
  });

  it('disposes of a table nobody waited for', async () => {
    const { cache, disposed } = setup();
    const file = new Blob(['a']);

    const loading = cache.acquire(file);
    cache.release(file);

    expect(await loading).toBeNull();
    expect(disposed).toEqual(['table']);
  });

  it('loads other bytes anew and answers null for a file that is not a LUT', async () => {
    const { cache, loaded } = setup(null);

    expect(await cache.acquire(new Blob(['a']))).toBeNull();
    expect(await cache.acquire(new Blob(['a']))).toBeNull();
    expect(loaded).toHaveLength(2);
  });
});
