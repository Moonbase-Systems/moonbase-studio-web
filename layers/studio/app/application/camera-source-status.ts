import type { Device, SourceError } from '../models/bridge/contract.generated';
import type { CameraSource } from '../models/source.domain';
import { isBridgeCameraId } from './camera-device-match';

/** Why a camera source shows no picture. */
export type CameraSourceIssue =
  | 'unset'
  | 'missing'
  | 'ambiguous'
  | 'busy'
  | 'denied'
  | 'lost'
  | 'failed'
  | 'needsBridge';

export const cameraSourceIssue = (input: {
  source: CameraSource | null;
  /** Bridge is connected and captures cameras. */
  bridgeOwnsCameras: boolean;
  devices: readonly Device[];
  /** Last `source.error` for this source, cleared by `source.recovered`. */
  error: SourceError | undefined;
  /** Why the name match after connecting found no single camera. */
  matchIssue?: 'none' | 'ambiguous';
}): CameraSourceIssue | null => {
  const deviceId = input.source?.deviceId;
  if (!deviceId) {
    return 'unset';
  }
  if (!input.bridgeOwnsCameras) {
    return isBridgeCameraId(deviceId) ? 'needsBridge' : null;
  }
  const code = input.error?.code;
  if (code === 'device_busy') {
    return 'busy';
  }
  if (code === 'permission_denied') {
    return 'denied';
  }
  if (!input.devices.some((device) => device.kind === 'camera' && device.id === deviceId)) {
    return input.matchIssue === 'ambiguous' ? 'ambiguous' : 'missing';
  }
  if (code === 'device_lost') {
    return 'lost';
  }
  // The contract asks to show an unknown code as a plain failure.
  return code ? 'failed' : null;
};

/** The i18n key of the caption for `issue`. */
export const cameraIssueKey = (issue: CameraSourceIssue): string =>
  issue === 'unset' ? 'studio.properties.camera.choose' : `studio.properties.camera.${issue}`;
