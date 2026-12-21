import { describe, expect, it } from 'vitest';

import { readBridgeRelease } from './bridge-release.domain';

const BASE = 'https://github.com/Moonbase-Systems/moonbase-bridge/releases';

describe('readBridgeRelease', () => {
  it('accepts a release from this repository', () => {
    const release = { version: '0.2.0', pageUrl: `${BASE}/tag/v0.2.0`, installerUrl: `${BASE}/download/v0.2.0/a.exe` };
    expect(readBridgeRelease(release)).toEqual(release);
    expect(readBridgeRelease({ ...release, installerUrl: null })).toEqual({ ...release, installerUrl: null });
  });

  it.each([
    null,
    'x',
    {},
    { version: '0.2', pageUrl: `${BASE}/tag/v0.2.0`, installerUrl: null },
    { version: '0.2.0', pageUrl: 'https://evil.example/', installerUrl: null },
    { version: '0.2.0', pageUrl: `${BASE}/tag/v0.2.0`, installerUrl: 'https://evil.example/a.exe' },
    { version: '0.2.0', pageUrl: `${BASE}/tag/v0.2.0` },
    { version: '0.2.0', pageUrl: 'http://github.com/Moonbase-Systems/moonbase-bridge/releases/x', installerUrl: null },
  ])('rejects %j', (value) => {
    expect(readBridgeRelease(value)).toBeNull();
  });
});
