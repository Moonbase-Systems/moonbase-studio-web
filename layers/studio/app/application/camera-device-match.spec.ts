import { describe, expect, it } from 'vitest';

import type { Device } from '../models/bridge/contract.generated';
import type { CameraSource, Source } from '../models/source.domain';
import {
  cameraMatchKey,
  isBridgeCameraId,
  matchBridgeCamera,
  normalizeCameraLabel,
  planCameraMatches,
} from './camera-device-match';

const MF_ID = '\\\\?\\usb#vid_046d&pid_0825&mi_00#7&1a2b3c&0&0000#{e5323777-f976-4f5b-9b55-b94699c46e44}\\global';
const BROWSER_ID = 'a'.repeat(64);

const cam = (id: string, name: string): Device => ({ id, name, kind: 'camera', isDefault: false }) as Device;
const camera = (id: string, name: string, deviceId?: string): CameraSource => ({
  id,
  type: 'camera',
  name,
  ...(deviceId ? { deviceId } : {}),
  settings: { width: 1280, height: 720 },
});

describe('camera device match', () => {
  it('normalizes labels', () => {
    expect(normalizeCameraLabel('Logitech HD Webcam C270 (046d:0825)')).toBe('logitech hd webcam c270');
    expect(normalizeCameraLabel('Logitech C270 (046D:0825F)')).toBe('logitech c270 (046d:0825f)');
    expect(normalizeCameraLabel('Logitech C270 (046D:082F)')).toBe('logitech c270');
    expect(normalizeCameraLabel('Integrated Camera (Front)')).toBe('integrated camera (front)');
    expect(normalizeCameraLabel('  Integrated   Camera ')).toBe('integrated camera');
  });

  it('recognizes Bridge ids', () => {
    expect(isBridgeCameraId(MF_ID)).toBe(true);
    expect(isBridgeCameraId('/dev/v4l/by-id/usb-046d_C270-video-index0')).toBe(true);
    expect(isBridgeCameraId('sim:kamery/zblizenie-1.mp4')).toBe(true);
    expect(isBridgeCameraId(BROWSER_ID)).toBe(false);
  });

  it('matches one camera by name and ignores other kinds', () => {
    const devices = [
      cam(MF_ID, 'Logitech HD Webcam C270'),
      { id: 'd', name: 'Logitech HD Webcam C270', kind: 'display', isDefault: false } as Device,
      { id: 'm', name: 'Logitech HD Webcam C270', kind: 'audio_input', isDefault: false } as Device,
    ];
    expect(matchBridgeCamera('Logitech HD Webcam C270 (046d:0825)', devices)).toEqual({
      kind: 'match',
      device: devices[0],
    });
    expect(matchBridgeCamera('Other', devices)).toEqual({ kind: 'none' });
    expect(matchBridgeCamera('', devices)).toEqual({ kind: 'none' });
    expect(
      matchBridgeCamera('Logitech HD Webcam C270', [...devices, cam('/dev/x', 'logitech hd webcam c270')]),
    ).toEqual({
      kind: 'ambiguous',
      deviceIds: [MF_ID, '/dev/x'],
    });
  });

  it('plans replacements from the browser label or the source name', () => {
    const devices = [cam(MF_ID, 'Logitech HD Webcam C270'), cam('/dev/v4l/by-id/integrated', 'Integrated Camera')];
    const sources: Source[] = [
      camera('s1', 'Renamed by me', 'browser-1'),
      camera('s2', 'Integrated Camera', 'browser-2'),
      camera('s3', 'Listed', MF_ID),
      camera('s4', 'Bridge shaped', '/dev/v4l/by-id/gone'),
      camera('s5', 'Tried', 'browser-5'),
      camera('s6', 'No device'),
      camera('s7', 'Unknown camera', 'browser-7'),
    ];
    const plan = planCameraMatches({
      sources,
      devices,
      browserCameras: [
        { deviceId: 'browser-1', label: 'Logitech HD Webcam C270 (046d:0825)' },
        { deviceId: 'browser-2', label: '' },
      ],
      tried: new Set([cameraMatchKey('s5', 'browser-5')]),
    });
    expect(plan.replacements).toEqual([
      { sourceId: 's1', fromDeviceId: 'browser-1', deviceId: MF_ID },
      {
        sourceId: 's2',
        fromDeviceId: 'browser-2',
        deviceId: '/dev/v4l/by-id/integrated',
        name: 'Integrated Camera',
      },
    ]);
    expect([...plan.unresolved]).toEqual([['s7', 'none']]);
  });

  it('takes the Bridge name when the source kept the browser label', () => {
    const plan = planCameraMatches({
      sources: [camera('s1', 'Logitech HD Webcam C270 (046d:0825)', 'b')],
      devices: [cam(MF_ID, 'Logitech HD Webcam C270')],
      browserCameras: [{ deviceId: 'b', label: 'Logitech HD Webcam C270 (046d:0825)' }],
      tried: new Set(),
    });
    expect(plan.replacements).toEqual([
      { sourceId: 's1', fromDeviceId: 'b', deviceId: MF_ID, name: 'Logitech HD Webcam C270' },
    ]);
  });

  it('matches two sources with one browser id to the same camera and reports ambiguity', () => {
    const plan = planCameraMatches({
      sources: [camera('s1', 'Cam', 'b'), camera('s2', 'Cam', 'b'), camera('s3', 'Twin', 'c')],
      devices: [cam(MF_ID, 'Cam'), cam('/dev/1', 'Twin'), cam('/dev/2', 'Twin')],
      browserCameras: [],
      tried: new Set(),
    });
    expect(plan.replacements.map((item) => [item.sourceId, item.deviceId])).toEqual([
      ['s1', MF_ID],
      ['s2', MF_ID],
    ]);
    expect([...plan.unresolved]).toEqual([['s3', 'ambiguous']]);
  });
});
