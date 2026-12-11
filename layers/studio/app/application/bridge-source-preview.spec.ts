import { describe, expect, it } from 'vitest';

import type { Device } from '../models/bridge/contract.generated';
import type { CameraSource, ScreenSource } from '../models/source.domain';
import {
  bridgeDisplays,
  bridgePreviewKey,
  type BridgePreviewSupport,
  bridgeScreenPick,
  bridgeSourcePreviewUrl,
} from './bridge-source-preview';

const display = (id: string, name: string, video?: { width: number; height: number }): Device =>
  ({
    id,
    name,
    kind: 'display',
    isDefault: id === 'a',
    ...(video ? { video: { ...video, frameRate: 60 } } : {}),
  }) as Device;
const camera = { id: 'cam', name: 'Cam', kind: 'camera', isDefault: false } as Device;

describe('bridge source preview', () => {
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

  const screens: BridgePreviewSupport = { preview: true, kinds: ['screen'] };
  const everything: BridgePreviewSupport = { preview: true, kinds: ['screen', 'camera'] };
  const screen = (extra: Partial<ScreenSource> = {}): ScreenSource => ({
    id: 's',
    name: 'S',
    type: 'screen',
    ...extra,
  });
  const webcam = (deviceId?: string): CameraSource => ({ id: 'c', name: 'C', type: 'camera', deviceId });

  it('keys a screen by the display Bridge lists', () => {
    const devices = [display('a', 'Main'), camera];
    expect(bridgePreviewKey(screen({ displayId: 'a' }), devices, screens)).toBe('display:a');
    expect(bridgePreviewKey(screen({ displayId: 'gone' }), devices, screens)).toBeNull();
    expect(bridgePreviewKey(screen(), devices, screens)).toBeNull();
    expect(
      bridgePreviewKey(screen({ displayId: 'a', settings: { captureTarget: 'window' } }), devices, screens),
    ).toBeNull();
    expect(bridgePreviewKey(screen({ displayId: 'a' }), devices, { preview: false, kinds: ['screen'] })).toBeNull();
    expect(bridgePreviewKey(screen({ displayId: 'a' }), devices, { preview: true, kinds: [] })).toBeNull();
  });

  it('keys a window by its own id, only when Bridge captures windows', () => {
    const windowId = 'window:chrome.exe:Chrome_WidgetWin_1:0x10';
    const windows: BridgePreviewSupport = { preview: true, kinds: ['screen', 'window'] };
    const picked = screen({ displayId: windowId, settings: { captureTarget: 'window', windowTitle: 'Docs' } });
    // Windows are not in the device list: Bridge finds the window itself.
    expect(bridgePreviewKey(picked, [], windows)).toBe(windowId);
    expect(bridgePreviewKey(picked, [], screens)).toBeNull();
    expect(
      bridgePreviewKey(screen({ displayId: 'display-1', settings: { captureTarget: 'window' } }), [], windows),
    ).toBeNull();
    expect(bridgePreviewKey(screen({ settings: { captureTarget: 'window' } }), [], windows)).toBeNull();
  });

  it('keys a camera only when Bridge captures cameras and lists the device', () => {
    const devices = [display('a', 'Main'), camera];
    expect(bridgePreviewKey(webcam('cam'), devices, screens)).toBeNull();
    expect(bridgePreviewKey(webcam('cam'), devices, everything)).toBe('camera:cam');
    expect(bridgePreviewKey(webcam('other'), devices, everything)).toBeNull();
    expect(bridgePreviewKey(webcam(), devices, everything)).toBeNull();
    // A display id is not a camera.
    expect(bridgePreviewKey(webcam('a'), devices, everything)).toBeNull();
  });

  it('tells an unset display from a listed one and from one Bridge no longer sees', () => {
    const devices = [display('a', 'Main')];
    expect(bridgeScreenPick(null, devices)).toBe('unset');
    expect(bridgeScreenPick(screen(), devices)).toBe('unset');
    expect(bridgeScreenPick(screen({ displayId: 'a' }), devices)).toBe('listed');
    expect(bridgeScreenPick(screen({ displayId: 'b' }), devices)).toBe('missing');
    expect(
      bridgeScreenPick(screen({ displayId: 'window:a.exe:C:0x1', settings: { captureTarget: 'window' } }), devices),
    ).toBe('window');
  });
});
