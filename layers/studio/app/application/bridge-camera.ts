import type { Device } from '../models/bridge/contract.generated';
import type { CameraSource } from '../models/source.domain';

/** A capture format a camera source asks for. Without `frameRate` the camera keeps its own. */
export type CameraFormat = { width: number; height: number; frameRate?: number };

/** A camera Bridge listed, ready for the picker. */
export type BridgeCameraChoice = { id: string; name: string; isDefault: boolean; formats: CameraFormat[] };

const FRAME_RATE_EPSILON = 0.01;

const formatOf = (mode: { width: number; height: number; frameRate?: number | null }): CameraFormat =>
  mode.frameRate
    ? { width: mode.width, height: mode.height, frameRate: mode.frameRate }
    : { width: mode.width, height: mode.height };

/** Equal size and frame rate. Two formats without a frame rate are equal. */
export const sameCameraFormat = (a: CameraFormat, b: CameraFormat): boolean => {
  if (a.width !== b.width || a.height !== b.height) {
    return false;
  }
  if (a.frameRate === undefined || b.frameRate === undefined) {
    return a.frameRate === b.frameRate;
  }
  return Math.abs(a.frameRate - b.frameRate) < FRAME_RATE_EPSILON;
};

/** The cameras among `devices`, in Bridge's order. Formats keep Bridge's order (largest first), without repeats. */
export const bridgeCameras = (devices: readonly Device[]): BridgeCameraChoice[] =>
  devices
    .filter((device) => device.kind === 'camera')
    .map((device) => {
      const formats: CameraFormat[] = [];
      for (const mode of device.formats ?? []) {
        const format = formatOf(mode);
        if (!formats.some((known) => sameCameraFormat(known, format))) {
          formats.push(format);
        }
      }
      return { id: device.id, name: device.name, isDefault: device.isDefault, formats };
    });

/** The format `source` asks for, or null when it lets Bridge choose (Auto). */
export const cameraFormatOf = (source: CameraSource | null): CameraFormat | null => {
  const settings = source?.settings;
  if (!settings?.width || !settings.height) {
    return null;
  }
  return formatOf({ width: settings.width, height: settings.height, frameRate: settings.frameRate });
};

/** On a camera switch, keep the asked format when the new camera offers it. Otherwise Auto (null). */
export const formatForCameraSwitch = (previous: CameraFormat | null, next: BridgeCameraChoice): CameraFormat | null => {
  if (!previous) {
    return null;
  }
  return next.formats.some((format) => sameCameraFormat(format, previous)) ? previous : null;
};

/** Whether a camera source names a device: none yet, one Bridge lists, or one Bridge does not see now. */
export type BridgeCameraPick = 'unset' | 'listed' | 'missing';

export const bridgeCameraPick = (source: CameraSource | null, devices: readonly Device[]): BridgeCameraPick => {
  if (!source?.deviceId) {
    return 'unset';
  }
  return devices.some((device) => device.kind === 'camera' && device.id === source.deviceId) ? 'listed' : 'missing';
};
