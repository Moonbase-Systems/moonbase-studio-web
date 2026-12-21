import { describe, expect, it } from 'vitest';

import { readStageDebug } from './stage-debug';

describe('stage debug parameters', () => {
  it('reads nothing from a plain address', () => {
    expect(readStageDebug('')).toEqual({});
  });

  it('reads the quality and the frozen time', () => {
    expect(readStageDebug('?landing-quality=high&landing-time=2')).toEqual({ quality: 'high', time: 2 });
    expect(readStageDebug('?landing-quality=off&landing-time=0')).toEqual({ quality: 'off', time: 0 });
  });

  it('ignores values it does not know', () => {
    expect(readStageDebug('?landing-quality=ultra&landing-time=')).toEqual({});
    expect(readStageDebug('?landing-time=-1')).toEqual({});
    expect(readStageDebug('?landing-time=soon')).toEqual({});
  });
});
