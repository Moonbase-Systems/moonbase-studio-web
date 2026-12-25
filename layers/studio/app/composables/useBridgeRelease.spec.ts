import { afterEach, describe, expect, it, vi } from 'vitest';

const BASE = 'https://github.com/Moonbase-Systems/moonbase-bridge/releases';
const good = { version: '0.2.0', pageUrl: `${BASE}/tag/v0.2.0`, installerUrl: null };

const load = async (fetchMock: (...args: unknown[]) => Promise<unknown>) => {
  vi.resetModules();
  vi.stubGlobal('$fetch', fetchMock);
  const { useBridgeRelease } = await import('./useBridgeRelease');
  return useBridgeRelease();
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useBridgeRelease', () => {
  it('asks the Studio server once for any number of callers', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ release: good });
    const { release, load: start } = await load(fetchMock);
    await Promise.all([start(), start()]);
    await start();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/bridge-release.json');
    expect(release.value).toEqual({ ...good, linuxX64Url: null, linuxArm64Url: null });
  });

  it('stays null when the request fails', async () => {
    const { release, load: start } = await load(() => Promise.reject(new Error('down')));
    await expect(start()).resolves.toBeUndefined();
    expect(release.value).toBeNull();
  });

  it('drops an answer that points outside this repository', async () => {
    const bad = { ...good, pageUrl: 'https://evil.example/' };
    const { release, load: start } = await load(() => Promise.resolve({ release: bad }));
    await start();
    expect(release.value).toBeNull();
  });
});

describe('readCpuHint', () => {
  it('asks the browser for the processor, and says nothing when it cannot', async () => {
    const { readCpuHint } = await import('./useBridgeRelease');
    const hint = { architecture: 'arm', bitness: '64' };
    const getHighEntropyValues = vi.fn().mockResolvedValue(hint);
    await expect(readCpuHint({ userAgentData: { getHighEntropyValues } })).resolves.toEqual(hint);
    expect(getHighEntropyValues).toHaveBeenCalledWith(['architecture', 'bitness']);
    await expect(readCpuHint({})).resolves.toBeNull();
    getHighEntropyValues.mockRejectedValue(new Error('denied'));
    await expect(readCpuHint({ userAgentData: { getHighEntropyValues } })).resolves.toBeNull();
  });
});
