import { describe, expect, it } from 'vitest';

import { BRIDGE_RELEASES_PAGE_URL, type BridgeRelease } from '../models/bridge-release.domain';
import { bridgeDownloadHref, bridgeDownloadLink, bridgeNeedsUpdate, bridgePlatform } from './bridge-download';

describe('bridgeDownloadHref', () => {
  it.each(['', undefined, null, 42, 'http://x', 'javascript:alert(1)', 'nie adres'])('rejects %j', (value) => {
    expect(bridgeDownloadHref(value)).toBeNull();
  });

  it('passes a valid https address through', () => {
    expect(bridgeDownloadHref('https://moonbasestudio.pl/bridge')).toBe('https://moonbasestudio.pl/bridge');
  });
});

const release: BridgeRelease = {
  version: '0.2.0',
  pageUrl: 'https://github.com/Moonbase-Systems/moonbase-bridge/releases/tag/v0.2.0',
  installerUrl: 'https://github.com/Moonbase-Systems/moonbase-bridge/releases/download/v0.2.0/setup.exe',
  linuxX64Url: null,
  linuxArm64Url: null,
};
const withLinux: BridgeRelease = {
  ...release,
  linuxX64Url: 'https://github.com/Moonbase-Systems/moonbase-bridge/releases/download/v0.2.0/x64.tar.gz',
  linuxArm64Url: 'https://github.com/Moonbase-Systems/moonbase-bridge/releases/download/v0.2.0/arm64.tar.gz',
};

describe('bridgeDownloadLink', () => {
  it('leads Windows x64 to the installer', () => {
    expect(bridgeDownloadLink('', release, 'windows-x64')).toEqual({
      href: release.installerUrl,
      version: '0.2.0',
      note: null,
    });
    expect(bridgeDownloadLink('', withLinux, 'windows-x64')).toEqual(bridgeDownloadLink('', release, 'windows-x64'));
  });

  it('leads Linux to the package of its architecture, with the install line', () => {
    expect(bridgeDownloadLink('', withLinux, 'linux-x64')).toMatchObject({
      href: withLinux.linuxX64Url,
      note: 'linux-install',
    });
    expect(bridgeDownloadLink('', withLinux, 'linux-arm64')).toMatchObject({
      href: withLinux.linuxArm64Url,
      note: 'linux-install',
    });
  });

  it('leads Linux to the release page when there is no package for it', () => {
    expect(bridgeDownloadLink('', release, 'linux-x64')).toMatchObject({ href: release.pageUrl, note: 'windows-only' });
    expect(bridgeDownloadLink('', { ...withLinux, linuxArm64Url: null }, 'linux-arm64')).toMatchObject({
      href: release.pageUrl,
      note: 'linux-missing',
    });
    expect(bridgeDownloadLink('', null, 'linux-x64')).toMatchObject({ href: BRIDGE_RELEASES_PAGE_URL, note: null });
    expect(bridgeDownloadLink('https://example.org/x', withLinux, 'linux-x64').note).toBeNull();
    expect(bridgeDownloadLink('', withLinux, 'other').note).toBe('windows-and-linux');
  });

  it('leads other systems to the release page and says Bridge is Windows only', () => {
    expect(bridgeDownloadLink('', release, 'other')).toEqual({
      href: release.pageUrl,
      version: '0.2.0',
      note: 'windows-only',
    });
  });

  it('leads an unknown system to the release page without the Windows sentence', () => {
    expect(bridgeDownloadLink('', release, 'unknown')).toEqual({
      href: release.pageUrl,
      version: '0.2.0',
      note: null,
    });
  });

  it('falls back to the release page when the release has no installer', () => {
    expect(bridgeDownloadLink('', { ...release, installerUrl: null }, 'windows-x64').href).toBe(release.pageUrl);
  });

  it('falls back to the newest-release page when nothing is known', () => {
    expect(bridgeDownloadLink('', null, 'windows-x64')).toEqual({
      href: BRIDGE_RELEASES_PAGE_URL,
      version: null,
      note: null,
    });
  });

  it('lets a valid https override win in every state', () => {
    const override = 'https://example.org/bridge';
    expect(bridgeDownloadLink(override, release, 'windows-x64').href).toBe(override);
    expect(bridgeDownloadLink(override, null, 'other').href).toBe(override);
    expect(bridgeDownloadLink(override, release, 'windows-x64').version).toBe('0.2.0');
  });

  it('ignores an override that is not https', () => {
    expect(bridgeDownloadLink('http://example.org/x', release, 'windows-x64').href).toBe(release.installerUrl);
    expect(bridgeDownloadLink('javascript:alert(1)', null, 'unknown').href).toBe(BRIDGE_RELEASES_PAGE_URL);
  });
});

describe('bridgePlatform', () => {
  it("trusts Bridge's hello when connected", () => {
    expect(bridgePlatform({ os: 'windows', arch: 'x86_64' }, 'Mozilla/5.0 (X11; Linux x86_64)')).toBe('windows-x64');
    expect(bridgePlatform({ os: 'linux', arch: 'x86_64' }, 'Mozilla/5.0 (Windows NT 10.0)')).toBe('linux-x64');
    expect(bridgePlatform({ os: 'linux', arch: 'aarch64' }, null)).toBe('linux-arm64');
    expect(bridgePlatform({ os: 'linux', arch: 'arm' }, null)).toBe('other');
    expect(bridgePlatform({ os: 'windows', arch: 'aarch64' }, null)).toBe('other');
  });

  it('falls back to the user agent', () => {
    expect(bridgePlatform(null, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('windows-x64');
    expect(bridgePlatform(null, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('other');
    expect(bridgePlatform(null, 'Mozilla/5.0 (X11; Linux x86_64)')).toBe('linux-x64');
    expect(bridgePlatform(null, 'Mozilla/5.0 (X11; Linux aarch64; rv:140.0)')).toBe('linux-arm64');
    expect(bridgePlatform(null, 'Mozilla/5.0 (X11; Linux i686)')).toBe('other');
    expect(bridgePlatform(null, 'Mozilla/5.0 (Linux; Android 14)')).toBe('other');
  });

  it("believes the processor hint over Chrome's fixed x86_64", () => {
    const chrome = 'Mozilla/5.0 (X11; Linux x86_64)';
    expect(bridgePlatform(null, chrome, { architecture: 'arm', bitness: '64' })).toBe('linux-arm64');
    expect(bridgePlatform(null, chrome, { architecture: 'x86', bitness: '64' })).toBe('linux-x64');
    expect(bridgePlatform(null, chrome, { architecture: 'arm', bitness: '32' })).toBe('other');
    expect(bridgePlatform(null, chrome, {})).toBe('linux-x64');
  });

  it('is unknown without a user agent', () => {
    expect(bridgePlatform(null, null)).toBe('unknown');
    expect(bridgePlatform(null, '')).toBe('unknown');
  });
});

describe('bridgeNeedsUpdate', () => {
  const base = { contractMajor: null, studioMajor: 1, outdated: false, refusedFormat: false };

  it('offers it to a connected Bridge that is older or refused the format', () => {
    expect(bridgeNeedsUpdate({ ...base, status: 'connected', outdated: true })).toBe(true);
    expect(bridgeNeedsUpdate({ ...base, status: 'connected', refusedFormat: true })).toBe(true);
    expect(bridgeNeedsUpdate({ ...base, status: 'connected' })).toBe(false);
  });

  it('offers it to an incompatible Bridge on an older major only', () => {
    expect(bridgeNeedsUpdate({ ...base, status: 'incompatible', contractMajor: 0 })).toBe(true);
    expect(bridgeNeedsUpdate({ ...base, status: 'incompatible', contractMajor: 2 })).toBe(false);
    expect(bridgeNeedsUpdate({ ...base, status: 'incompatible', contractMajor: 2, outdated: true })).toBe(true);
  });

  it('offers nothing in other states', () => {
    for (const status of ['offline', 'stopped', 'connecting', 'handshaking']) {
      expect(bridgeNeedsUpdate({ ...base, status, outdated: true, refusedFormat: true })).toBe(false);
    }
  });
});
