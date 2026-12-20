import { describe, expect, it } from 'vitest';

import { bridgeDownloadHref } from './bridge-download';

describe('bridgeDownloadHref', () => {
  it.each(['', undefined, null, 42, 'http://x', 'javascript:alert(1)', 'nie adres'])('rejects %j', (value) => {
    expect(bridgeDownloadHref(value)).toBeNull();
  });

  it('passes a valid https address through', () => {
    expect(bridgeDownloadHref('https://moonbasestudio.pl/bridge')).toBe('https://moonbasestudio.pl/bridge');
  });
});
