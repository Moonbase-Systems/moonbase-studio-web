import { describe, expect, it } from 'vitest';

import type { BridgeArch, BridgeAsset, BridgeOs } from '../models/bridge-release.domain';
import { detectBridgePlatform, primaryAssetIndex } from './bridge-platform.utils';

const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';
const LINUX_ARM = 'Mozilla/5.0 (X11; Linux aarch64; rv:133.0) Gecko/20100101 Firefox/133.0';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';

const detect = (userAgent: string, maxTouchPoints = 0, architecture?: string) =>
  detectBridgePlatform({ userAgent, maxTouchPoints, architecture });

describe('detectBridgePlatform', () => {
  it.each([
    [WINDOWS, 'windows'],
    [MAC, 'macos'],
    [LINUX, 'linux'],
  ])('knows the system of %s', (userAgent, os) => {
    expect(detect(userAgent)?.os).toBe(os);
  });

  it('knows the architecture when the browser tells it', () => {
    expect(detect(LINUX_ARM)).toEqual({ os: 'linux', arch: 'arm64' });
    expect(detect(WINDOWS, 0, 'arm')).toEqual({ os: 'windows', arch: 'arm64' });
    expect(detect(WINDOWS, 0, 'x86')).toEqual({ os: 'windows', arch: 'x64' });
  });

  it.each([
    [ANDROID, 5],
    [IPHONE, 5],
    [MAC, 5],
    ['curl/8.0', 0],
  ])('returns null for a phone, a tablet or an unknown client: %s', (userAgent, touchPoints) => {
    expect(detect(userAgent, touchPoints)).toBeNull();
  });
});

describe('primaryAssetIndex', () => {
  const asset = (os: BridgeOs, arch: BridgeArch): BridgeAsset => ({
    os,
    arch,
    kind: 'archive',
    fileName: `${os}-${arch}`,
    url: '',
  });
  const assets = [asset('windows', 'x64'), asset('linux', 'x64'), asset('linux', 'arm64')];

  it('takes the same system and architecture', () => {
    expect(primaryAssetIndex(assets, { os: 'linux', arch: 'arm64' })).toBe(2);
  });

  it('takes the first file of the system when the architecture is unknown or missing', () => {
    expect(primaryAssetIndex(assets, { os: 'linux' })).toBe(1);
    expect(primaryAssetIndex(assets, { os: 'windows', arch: 'arm64' })).toBe(0);
  });

  it('takes the first file without a match', () => {
    expect(primaryAssetIndex(assets, { os: 'macos' })).toBe(0);
    expect(primaryAssetIndex(assets, null)).toBe(0);
  });
});
