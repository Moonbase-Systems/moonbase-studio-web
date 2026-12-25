import { describe, expect, it, vi } from 'vitest';

import fixture from './__fixtures__/github-release-latest.json';
import { createBridgeReleaseCache, parseLatestRelease } from './bridge-release';

const BASE = 'https://github.com/Moonbase-Systems/moonbase-bridge/releases';
const INSTALLER = `${BASE}/download/v0.2.0/moonbase-bridge-0.2.0-windows-x64-setup.exe`;

const withAssets = (assets: unknown) => ({ ...fixture, assets });

describe('parseLatestRelease', () => {
  it('reads the real v0.2.0 answer', () => {
    expect(parseLatestRelease(fixture)).toEqual({
      version: '0.2.0',
      pageUrl: `${BASE}/tag/v0.2.0`,
      installerUrl: INSTALLER,
      linuxX64Url: null,
      linuxArm64Url: null,
    });
  });

  it('reads the Linux packages of a release, each only with its own address', () => {
    const asset = (suffix: string) => ({
      name: `moonbase-bridge-0.2.0-${suffix}`,
      browser_download_url: `${BASE}/download/v0.2.0/moonbase-bridge-0.2.0-${suffix}`,
    });
    const assets = [...fixture.assets, asset('linux-x64.tar.gz'), asset('linux-arm64.tar.gz.sha256')];
    expect(parseLatestRelease(withAssets(assets))).toMatchObject({
      installerUrl: INSTALLER,
      linuxX64Url: asset('linux-x64.tar.gz').browser_download_url,
      linuxArm64Url: null,
    });
    expect(parseLatestRelease(withAssets([asset('linux-arm64.tar.gz')]))).toMatchObject({
      installerUrl: null,
      linuxX64Url: null,
      linuxArm64Url: asset('linux-arm64.tar.gz').browser_download_url,
    });
    const foreign = { ...asset('linux-x64.tar.gz'), browser_download_url: 'https://evil.example/x.tar.gz' };
    expect(parseLatestRelease(withAssets([foreign]))?.linuxX64Url).toBeNull();
  });

  it('has no installer link when the release has no installer', () => {
    const assets = fixture.assets.filter((asset) => !asset.name.endsWith('-setup.exe'));
    expect(parseLatestRelease(withAssets(assets))?.installerUrl).toBeNull();
    expect(parseLatestRelease(withAssets(undefined))?.installerUrl).toBeNull();
    expect(parseLatestRelease(withAssets('x'))?.installerUrl).toBeNull();
  });

  it('does not take an address from a foreign host', () => {
    const assets = [
      {
        name: 'moonbase-bridge-0.2.0-windows-x64-setup.exe',
        browser_download_url: 'https://evil.example/moonbase-bridge-0.2.0-windows-x64-setup.exe',
      },
    ];
    expect(parseLatestRelease(withAssets(assets))?.installerUrl).toBeNull();
  });

  it('does not take an address of another repository, version or scheme', () => {
    for (const url of [
      INSTALLER.replace('Moonbase-Systems', 'Other'),
      INSTALLER.replace('v0.2.0/', 'v0.1.0/'),
      INSTALLER.replace('https:', 'http:'),
      `${INSTALLER}?x=1`,
    ]) {
      const assets = [{ name: 'moonbase-bridge-0.2.0-windows-x64-setup.exe', browser_download_url: url }];
      expect(parseLatestRelease(withAssets(assets))?.installerUrl).toBeNull();
    }
  });

  it('ignores non-object assets and a non-string name', () => {
    const assets = [null, 'x', 5, { name: 5, browser_download_url: INSTALLER }];
    expect(parseLatestRelease(withAssets(assets))?.installerUrl).toBeNull();
  });

  it('builds the page address from the version, not from html_url', () => {
    const release = parseLatestRelease({ ...fixture, html_url: 'https://evil.example/' });
    expect(release?.pageUrl).toBe(`${BASE}/tag/v0.2.0`);
  });

  it.each([
    ['a draft', { ...fixture, draft: true }],
    ['a prerelease', { ...fixture, prerelease: true }],
    ['a tag with a suffix', { ...fixture, tag_name: 'v0.3.0-rc.1' }],
    ['a tag without v', { ...fixture, tag_name: '0.2.0' }],
    ['a tag with a leading zero', { ...fixture, tag_name: 'v01.2.3' }],
    ['a huge number', { ...fixture, tag_name: 'v99999999999999999999.0.0' }],
    ['a tag that is not text', { ...fixture, tag_name: 2 }],
    ['null', null],
    ['a string', 'v0.2.0'],
    ['an array', [fixture]],
    ['a number', 7],
  ])('rejects %s', (_label, json) => {
    expect(parseLatestRelease(json)).toBeNull();
  });
});

const flush = async () => {
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve();
  }
};

describe('createBridgeReleaseCache', () => {
  const HOUR = 3_600_000;
  const MINUTE = 60_000;
  const setup = (fetchLatest: () => Promise<unknown>) => {
    let time = 1_000_000;
    const onError = vi.fn();
    const cache = createBridgeReleaseCache({ fetchLatest, now: () => time, onError });
    return {
      cache,
      onError,
      advance: (ms: number) => {
        time += ms;
      },
    };
  };

  it('asks GitHub once within the hour', async () => {
    const fetchLatest = vi.fn().mockResolvedValue(fixture);
    const { cache, advance } = setup(fetchLatest);
    expect((await cache.get())?.version).toBe('0.2.0');
    advance(HOUR - 1);
    await cache.get();
    expect(fetchLatest).toHaveBeenCalledTimes(1);
  });

  it('asks again after the hour and hands out the old answer meanwhile', async () => {
    const newer = { ...fixture, tag_name: 'v0.3.0' };
    const fetchLatest = vi.fn().mockResolvedValueOnce(fixture).mockResolvedValueOnce(newer);
    const { cache, advance } = setup(fetchLatest);
    await cache.get();
    advance(HOUR);
    expect((await cache.get())?.version).toBe('0.2.0');
    expect(fetchLatest).toHaveBeenCalledTimes(2);
    await flush();
    expect((await cache.get())?.version).toBe('0.3.0');
    expect(fetchLatest).toHaveBeenCalledTimes(2);
  });

  it('answers null after a failure without an earlier success and waits 5 minutes', async () => {
    const fetchLatest = vi.fn().mockRejectedValue(new Error('offline'));
    const { cache, advance, onError } = setup(fetchLatest);
    expect(await cache.get()).toBeNull();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith('offline');
    advance(5 * MINUTE - 1);
    expect(await cache.get()).toBeNull();
    expect(fetchLatest).toHaveBeenCalledTimes(1);
    advance(1);
    await cache.get();
    expect(fetchLatest).toHaveBeenCalledTimes(2);
  });

  it('treats an answer that does not parse as a failure', async () => {
    const fetchLatest = vi.fn().mockResolvedValue({ tag_name: 'nope' });
    const { cache, onError } = setup(fetchLatest);
    expect(await cache.get()).toBeNull();
    await cache.get();
    expect(fetchLatest).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('keeps the old good answer after a failure', async () => {
    const fetchLatest = vi.fn().mockResolvedValueOnce(fixture).mockRejectedValue(new Error('boom'));
    const { cache, advance } = setup(fetchLatest);
    await cache.get();
    advance(HOUR);
    await cache.get();
    await flush();
    advance(MINUTE);
    expect((await cache.get())?.version).toBe('0.2.0');
    expect(fetchLatest).toHaveBeenCalledTimes(2);
  });

  it('shares one request between parallel callers', async () => {
    let resolve: (value: unknown) => void = () => {};
    const fetchLatest = vi.fn(() => new Promise((done) => (resolve = done)));
    const { cache } = setup(fetchLatest);
    const both = Promise.all([cache.get(), cache.get()]);
    await flush();
    resolve(fixture);
    const [a, b] = await both;
    expect(fetchLatest).toHaveBeenCalledTimes(1);
    expect(a?.version).toBe('0.2.0');
    expect(b?.version).toBe('0.2.0');
  });

  it('never rejects, even when fetch throws synchronously or the logger breaks', async () => {
    const fetchLatest = vi.fn(() => {
      throw new Error('sync');
    });
    const cache = createBridgeReleaseCache({
      fetchLatest,
      now: () => 0,
      onError: () => {
        throw new Error('logger');
      },
    });
    await expect(cache.get()).resolves.toBeNull();
  });

  it('asks again after a synchronous throw once the wait is over', async () => {
    const fetchLatest = vi.fn(() => {
      throw new Error('sync');
    });
    const { cache, advance } = setup(fetchLatest);
    expect(await cache.get()).toBeNull();
    advance(5 * MINUTE);
    expect(await cache.get()).toBeNull();
    expect(fetchLatest).toHaveBeenCalledTimes(2);
  });

  it('keeps the old answer for as long as GitHub stays down', async () => {
    const fetchLatest = vi.fn().mockResolvedValueOnce(fixture).mockRejectedValue(new Error('down'));
    const { cache, advance } = setup(fetchLatest);
    await cache.get();
    for (let i = 0; i < 5; i += 1) {
      advance(HOUR);
      expect((await cache.get())?.version).toBe('0.2.0');
      await flush();
    }
  });
});
