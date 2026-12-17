import { describe, expect, it } from 'vitest';

import type { Device } from '../models/bridge/contract.generated';
import type { CameraSource } from '../models/source.domain';
import {
  bridgeCameraPick,
  bridgeCameras,
  cameraFormatOf,
  formatForCameraSwitch,
  sameCameraFormat,
} from './bridge-camera';

const cam = (id: string, name: string, formats?: Device['formats']): Device =>
  ({ id, name, kind: 'camera', isDefault: id === 'c1', ...(formats !== undefined ? { formats } : {}) }) as Device;
const display = { id: 'd1', name: 'Main', kind: 'display', isDefault: true } as Device;
const mic = { id: 'm1', name: 'Mic', kind: 'audio_input', isDefault: true } as Device;
const source = (settings?: CameraSource['settings'], deviceId?: string): CameraSource => ({
  id: 's1',
  type: 'camera',
  name: 'Cam',
  ...(deviceId ? { deviceId } : {}),
  ...(settings ? { settings } : {}),
});

describe('bridge cameras', () => {
  it('lists only cameras in order and drops repeated formats', () => {
    const list = bridgeCameras([
      display,
      cam('c1', 'Front', [
        { width: 1920, height: 1080, frameRate: 30 },
        { width: 1920, height: 1080, frameRate: 30.00003 },
        { width: 1280, height: 720, frameRate: 60 },
      ]),
      mic,
      cam('c2', 'Back'),
      cam('c3', 'Old', null),
    ]);
    expect(list).toEqual([
      {
        id: 'c1',
        name: 'Front',
        isDefault: true,
        formats: [
          { width: 1920, height: 1080, frameRate: 30 },
          { width: 1280, height: 720, frameRate: 60 },
        ],
      },
      { id: 'c2', name: 'Back', isDefault: false, formats: [] },
      { id: 'c3', name: 'Old', isDefault: false, formats: [] },
    ]);
  });

  it('compares formats by size and frame rate', () => {
    expect(sameCameraFormat({ width: 1, height: 1, frameRate: 30 }, { width: 1, height: 1, frameRate: 30.00003 })).toBe(
      true,
    );
    expect(sameCameraFormat({ width: 1, height: 1 }, { width: 1, height: 1 })).toBe(true);
    expect(sameCameraFormat({ width: 1, height: 1 }, { width: 1, height: 1, frameRate: 30 })).toBe(false);
    expect(sameCameraFormat({ width: 2, height: 1 }, { width: 1, height: 1 })).toBe(false);
  });

  it('reads the asked format from the source', () => {
    expect(cameraFormatOf(null)).toBeNull();
    expect(cameraFormatOf(source())).toBeNull();
    expect(cameraFormatOf(source({ width: 1280 }))).toBeNull();
    expect(cameraFormatOf(source({ width: 1280, height: 720 }))).toEqual({ width: 1280, height: 720 });
    expect(cameraFormatOf(source({ width: 1280, height: 720, frameRate: 30, audioInputDeviceId: 'x' }))).toEqual({
      width: 1280,
      height: 720,
      frameRate: 30,
    });
  });

  it('keeps the format on a camera switch only when the new camera offers it', () => {
    const [next] = bridgeCameras([cam('c1', 'Front', [{ width: 1280, height: 720, frameRate: 30 }])]);
    expect(formatForCameraSwitch({ width: 1280, height: 720, frameRate: 30 }, next!)).toEqual({
      width: 1280,
      height: 720,
      frameRate: 30,
    });
    expect(formatForCameraSwitch({ width: 1920, height: 1080, frameRate: 30 }, next!)).toBeNull();
    expect(formatForCameraSwitch(null, next!)).toBeNull();
  });

  it('tells an unset, listed and missing camera apart', () => {
    const devices = [cam('c1', 'Front'), display];
    expect(bridgeCameraPick(null, devices)).toBe('unset');
    expect(bridgeCameraPick(source(), devices)).toBe('unset');
    expect(bridgeCameraPick(source(undefined, 'c1'), devices)).toBe('listed');
    expect(bridgeCameraPick(source(undefined, 'c9'), devices)).toBe('missing');
    expect(bridgeCameraPick(source(undefined, 'd1'), devices)).toBe('missing');
  });
});
