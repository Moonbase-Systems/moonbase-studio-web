import { describe, expect, it, vi } from 'vitest';

import { BRIDGE_RELEASE_FALLBACK } from '../constants/bridge-release';
import { BRIDGE_LATEST_RELEASE_API_URL, BRIDGE_RELEASES_URL } from '../constants/links';
import { loadLatestBridgeRelease, parseBridgeRelease } from './bridge-release.utils';

const file = (tag: string, name: string) => ({
  name,
  browser_download_url: `${BRIDGE_RELEASES_URL}/download/${tag}/${name}`,
});

const release = (tag: string, names: string[]) => ({
  tag_name: tag,
  html_url: `${BRIDGE_RELEASES_URL}/tag/${tag}`,
  assets: names.map((name) => file(tag, name)),
});

/* Trimmed answers of `gh api repos/Moonbase-Systems/moonbase-bridge/releases`. */
const V010 = release('v0.1.0', [
  'moonbase-bridge-0.1.0-windows-x64.zip',
  'moonbase-bridge-0.1.0-windows-x64.zip.sha256',
]);
const V011 = release('v0.1.1', [
  'moonbase-bridge-0.1.1-windows-x64-setup.exe',
  'moonbase-bridge-0.1.1-windows-x64-setup.exe.sha256',
  'moonbase-bridge-0.1.1-windows-x64.zip',
  'moonbase-bridge-0.1.1-windows-x64.zip.sha256',
]);

const V030 = release('v0.3.0', [
  'moonbase-bridge-0.3.0-windows-x64-setup.exe',
  'moonbase-bridge-0.3.0-windows-x64-setup.exe.sha256',
  'moonbase-bridge-0.3.0-windows-x64.zip',
  'moonbase-bridge-0.3.0-windows-x64.zip.sha256',
]);

const summary = (payload: unknown) =>
  parseBridgeRelease(payload)?.assets.map(({ os, arch, kind }) => `${os}-${arch}-${kind}`);

describe('parseBridgeRelease', () => {
  it('reads v0.1.0, which has only the zip', () => {
    expect(parseBridgeRelease(V010)).toMatchObject({ version: '0.1.0', tag: 'v0.1.0' });
    expect(summary(V010)).toEqual(['windows-x64-archive']);
  });

  it('reads v0.1.1, which added the installer', () => {
    expect(parseBridgeRelease(V011)).toMatchObject({ version: '0.1.1', tag: 'v0.1.1' });
    expect(summary(V011)).toEqual(['windows-x64-installer', 'windows-x64-archive']);
  });

  it('reads v0.3.0 into the same value as the fallback', () => {
    expect(parseBridgeRelease(V030)).toEqual(BRIDGE_RELEASE_FALLBACK);
  });

  it('picks up new systems and orders them, installers first', () => {
    const payload = release('v1.0.0', [
      'moonbase-bridge-1.0.0-linux-arm64.tar.gz',
      'moonbase-bridge-1.0.0-linux-x64.tar.gz',
      'moonbase-bridge-1.0.0-linux-x64.AppImage',
      'moonbase-bridge-1.0.0-macos-arm64.dmg',
      'moonbase-bridge-1.0.0-windows-x64.zip',
      'moonbase-bridge-1.0.0-windows-arm64-setup.exe',
      'moonbase-bridge-1.0.0-windows-x64-setup.exe',
    ]);

    expect(summary(payload)).toEqual([
      'windows-x64-installer',
      'windows-x64-archive',
      'windows-arm64-installer',
      'macos-arm64-installer',
      'linux-x64-installer',
      'linux-x64-tarball',
      'linux-arm64-tarball',
    ]);
  });

  it.each([
    'moonbase-bridge-1.0.0-windows-x64.zip.sha256',
    'moonbase-bridge-1.0.0-windows-x64-dev.zip',
    'moonbase-bridge-1.0.0-windows-x86.zip',
    'moonbase-bridge-1.0.0-windows-x64.exe',
    'moonbase-bridge-0.9.0-windows-x64.zip',
    'notes.txt',
  ])('skips %s', (name) => {
    expect(parseBridgeRelease(release('v1.0.0', [name]))).toBeNull();
  });

  it.each([
    null,
    undefined,
    'text',
    42,
    [],
    {},
    { message: 'API rate limit exceeded' },
    { tag_name: 1, assets: [] },
    { ...V011, tag_name: 'latest' },
    { ...V011, assets: 'none' },
    { ...V011, assets: [] },
    { ...V011, assets: [null, 7, {}, { name: 5 }, { name: 'moonbase-bridge-0.1.1-windows-x64.zip' }] },
  ])('returns null for %j', (payload) => {
    expect(parseBridgeRelease(payload)).toBeNull();
  });

  it.each([
    'https://example.com/moonbase-bridge-0.1.1-windows-x64.zip',
    'http://github.com/Moonbase-Systems/moonbase-bridge/releases/download/v0.1.1/a.zip',
    'https://github.com/Moonbase-Systems/moonbase-bridge-evil/releases/download/v0.1.1/a.zip',
    'https://github.com/Moonbase-Systems/moonbase-bridge/../../evil/releases/download/v0.1.1/a.zip',
    'javascript:alert(1)',
  ])('rejects the foreign address %s', (url) => {
    const payload = {
      ...V011,
      assets: [{ name: 'moonbase-bridge-0.1.1-windows-x64.zip', browser_download_url: url }],
    };

    expect(parseBridgeRelease(payload)).toBeNull();
  });

  it('replaces a foreign release page', () => {
    const parsed = parseBridgeRelease({ ...V011, html_url: 'https://example.com/' });

    expect(parsed?.url).toBe(`${BRIDGE_RELEASES_URL}/tag/v0.1.1`);
  });
});

describe('loadLatestBridgeRelease', () => {
  const current = BRIDGE_RELEASE_FALLBACK;
  const answer = (body: string, status = 200) =>
    vi.fn<typeof fetch>().mockResolvedValue(new Response(body, { status }));

  it('asks once, without extra headers, and returns the new release', async () => {
    const request = answer(JSON.stringify(V010));

    await expect(loadLatestBridgeRelease(current, request)).resolves.toMatchObject({ tag: 'v0.1.0' });
    expect(request).toHaveBeenCalledExactlyOnceWith(BRIDGE_LATEST_RELEASE_API_URL, {
      signal: expect.any(AbortSignal),
    });
  });

  it.each([
    ['a rate limit', answer('{"message":"API rate limit exceeded"}', 403)],
    ['an error status with a release in it', answer(JSON.stringify(V010), 500)],
    ['a body that is not JSON', answer('<html>')],
    ['an unknown answer', answer('{}')],
    ['no network', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed'))],
    ['a timeout', vi.fn<typeof fetch>().mockRejectedValue(new DOMException('timed out', 'TimeoutError'))],
  ])('keeps the current release on %s', async (_, request) => {
    await expect(loadLatestBridgeRelease(current, request)).resolves.toBe(current);
  });
});
