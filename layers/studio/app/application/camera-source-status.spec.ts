import { describe, expect, it } from 'vitest';

import type { Device, SourceError } from '../models/bridge/contract.generated';
import type { CameraSource } from '../models/source.domain';
import { cameraIssueKey, cameraSourceIssue } from './camera-source-status';

const MF_ID = '\\\\?\\usb#vid_046d&pid_0825';
const devices = [{ id: MF_ID, name: 'Cam', kind: 'camera', isDefault: true } as Device];
const source = (deviceId?: string): CameraSource => ({
  id: 's1',
  type: 'camera',
  name: 'Cam',
  ...(deviceId ? { deviceId } : {}),
});
const error = (code: string): SourceError => ({ sourceId: 's1', code, message: '' });
const issue = (input: Partial<Parameters<typeof cameraSourceIssue>[0]>) =>
  cameraSourceIssue({ source: source(MF_ID), bridgeOwnsCameras: true, devices, error: undefined, ...input });

describe('camera source status', () => {
  it('asks to choose a camera when none is set', () => {
    expect(issue({ source: null })).toBe('unset');
    expect(issue({ source: source() })).toBe('unset');
    expect(issue({ source: source(), bridgeOwnsCameras: false })).toBe('unset');
  });

  it('maps Bridge errors', () => {
    expect(issue({})).toBeNull();
    expect(issue({ error: error('device_busy') })).toBe('busy');
    expect(issue({ error: error('permission_denied') })).toBe('denied');
    expect(issue({ error: error('device_lost') })).toBe('lost');
    expect(issue({ error: error('something_new') })).toBe('failed');
  });

  it('reports a camera Bridge does not list', () => {
    expect(issue({ source: source('browser') })).toBe('missing');
    expect(issue({ source: source('browser'), matchIssue: 'ambiguous' })).toBe('ambiguous');
    expect(issue({ source: source('browser'), error: error('device_lost') })).toBe('missing');
    expect(issue({ source: source('browser'), error: error('device_busy') })).toBe('busy');
  });

  it('asks for Bridge when a Bridge camera is opened without it', () => {
    expect(issue({ bridgeOwnsCameras: false })).toBe('needsBridge');
    expect(issue({ bridgeOwnsCameras: false, source: source('browser') })).toBeNull();
  });

  it('names the caption key', () => {
    expect(cameraIssueKey('unset')).toBe('studio.properties.camera.choose');
    expect(cameraIssueKey('busy')).toBe('studio.properties.camera.busy');
  });
});
