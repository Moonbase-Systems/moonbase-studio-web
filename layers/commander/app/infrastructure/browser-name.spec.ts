import { describe, expect, it } from 'vitest';

import { browserName } from './browser-name';

describe('browser name', () => {
  it('names the browser and the system', () => {
    const brands = [{ brand: 'Not)A;Brand' }, { brand: 'Chromium' }, { brand: 'Google Chrome' }];
    expect(browserName({ userAgentData: { brands, platform: 'Linux' } })).toBe('Studio (Chrome, Linux)');
  });

  it('is just Studio in a browser that does not tell', () => {
    expect(browserName({})).toBe('Studio');
  });
});
