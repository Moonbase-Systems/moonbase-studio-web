import { describe, expect, it } from 'vitest';

import { compareVersionCores, isBridgeOutdated, parseVersionCore } from './bridge-version';

describe('parseVersionCore', () => {
  it('reads plain, prefixed and suffixed versions', () => {
    expect(parseVersionCore('0.2.0')).toEqual([0, 2, 0]);
    expect(parseVersionCore('v0.2.0')).toEqual([0, 2, 0]);
    expect(parseVersionCore('0.2.0-dev')).toEqual([0, 2, 0]);
    expect(parseVersionCore('1.10.3+build.5')).toEqual([1, 10, 3]);
  });

  it.each([null, undefined, 42, '', 'abc', '1.2', '1.2.x', '99999999999999999999.0.0'])('rejects %j', (value) => {
    expect(parseVersionCore(value)).toBeNull();
  });
});

describe('compareVersionCores', () => {
  it('compares numerically, not as text', () => {
    expect(compareVersionCores([0, 10, 0], [0, 9, 0])).toBe(1);
    expect(compareVersionCores([1, 0, 0], [0, 99, 99])).toBe(1);
    expect(compareVersionCores([0, 1, 1], [0, 2, 0])).toBe(-1);
    expect(compareVersionCores([0, 2, 0], [0, 2, 0])).toBe(0);
  });
});

describe('isBridgeOutdated', () => {
  it('is true only for an older installed version', () => {
    expect(isBridgeOutdated('0.1.1', '0.2.0')).toBe(true);
    expect(isBridgeOutdated('0.2.0', '0.2.0')).toBe(false);
    expect(isBridgeOutdated('0.3.0', '0.2.0')).toBe(false);
  });

  it('treats v-prefix and suffix as the same version', () => {
    expect(isBridgeOutdated('0.2.0', 'v0.2.0')).toBe(false);
    expect(isBridgeOutdated('0.2.0-dev', '0.2.0')).toBe(false);
  });

  it.each([
    [null, '0.2.0'],
    ['0.1.0', null],
    ['', '0.2.0'],
    ['abc', '0.2.0'],
    ['1.2', '0.2.0'],
    ['0.1.0', 'abc'],
  ])('is false when a version is unknown (%j, %j)', (installed, latest) => {
    expect(isBridgeOutdated(installed, latest)).toBe(false);
  });
});
