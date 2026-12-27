import { describe, expect, it } from 'vitest';

import { pathSegments } from './path-segments';

describe('pathSegments', () => {
  it('cuts a Windows path after each separator', () => {
    expect(pathSegments('C:\\Users\\Ola\\directors')).toEqual(['C:\\', 'Users\\', 'Ola\\', 'directors']);
  });

  it('keeps a leading and a trailing separator of a POSIX path', () => {
    expect(pathSegments('/home/ola/directors/')).toEqual(['/', 'home/', 'ola/', 'directors/']);
  });

  it('gives the path back when joined', () => {
    const path = '\\\\server\\share\\a b';
    expect(pathSegments(path).join('')).toBe(path);
    expect(pathSegments('')).toEqual([]);
  });
});
