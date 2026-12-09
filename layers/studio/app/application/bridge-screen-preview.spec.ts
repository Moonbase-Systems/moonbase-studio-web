import { describe, expect, it } from 'vitest';

import type { Device } from '../models/bridge/contract.generated';
import { bridgeCanShowScreen, bridgeDisplays, bridgeSourcePreviewUrl } from './bridge-screen-preview';

const display = (id: string, name: string, video?: { width: number; height: number }): Device =>
  ({
    id,
    name,
    kind: 'display',
    isDefault: id === 'a',
    ...(video ? { video: { ...video, frameRate: 60 } } : {}),
  }) as Device;
const camera = { id: 'cam', name: 'Cam', kind: 'camera', isDefault: false } as Device;

describe('bridge screen preview', () => {
  it('lists only displays and carries the native size when Bridge reports one', () => {
    const list = bridgeDisplays([display('a', 'Main', { width: 1920, height: 1080 }), camera, display('b', 'Side')]);
    expect(list).toEqual([
      { id: 'a', name: 'Main', isDefault: true, width: 1920, height: 1080 },
      { id: 'b', name: 'Side', isDefault: false },
    ]);
  });

  it('builds the preview address and changes it for a retry', () => {
    const first = bridgeSourcePreviewUrl('http://127.0.0.1:9473', 'src 1');
    expect(first).toBe('http://127.0.0.1:9473/sources/src%201.mjpeg?width=960&fps=30');
    const retry = bridgeSourcePreviewUrl('http://127.0.0.1:9473', 'src 1', { width: 320, fps: 5, attempt: 2 });
    expect(retry).toBe('http://127.0.0.1:9473/sources/src%201.mjpeg?width=320&fps=5&try=2');
  });

  it('asks for the raw stream by its own extension', () => {
    expect(bridgeSourcePreviewUrl('http://127.0.0.1:9473', 'src', { format: 'raw', fps: 60 })).toBe(
      'http://127.0.0.1:9473/sources/src.rgba?width=960&fps=60',
    );
  });

  it('shows a screen from Bridge only when it is a display Bridge lists', () => {
    const devices = [display('a', 'Main')];
    expect(bridgeCanShowScreen({ displayId: 'a' }, devices)).toBe(true);
    expect(bridgeCanShowScreen({ displayId: 'gone' }, devices)).toBe(false);
    expect(bridgeCanShowScreen({}, devices)).toBe(false);
    expect(bridgeCanShowScreen({ displayId: 'a', settings: { captureTarget: 'window' } }, devices)).toBe(false);
  });
});
