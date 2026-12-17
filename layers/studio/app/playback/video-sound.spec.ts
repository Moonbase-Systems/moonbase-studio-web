import { describe, expect, it } from 'vitest';

import { mayUnmuteVideo, sharedFileVideoKey } from './video-sound';

describe('sharedFileVideoKey', () => {
  it('gives two sources with one file two keys, and one source one key', () => {
    expect(sharedFileVideoKey('a', 'blob:1')).not.toBe(sharedFileVideoKey('b', 'blob:1'));
    expect(sharedFileVideoKey('a', 'blob:1')).toBe(sharedFileVideoKey('a', 'blob:1'));
  });
});

describe('mayUnmuteVideo', () => {
  it('waits for a running context and a first click', () => {
    expect(mayUnmuteVideo('suspended', true)).toBe(false);
    expect(mayUnmuteVideo('running', false)).toBe(false);
    expect(mayUnmuteVideo('running', true)).toBe(true);
    expect(mayUnmuteVideo('running', undefined)).toBe(true);
  });
});
