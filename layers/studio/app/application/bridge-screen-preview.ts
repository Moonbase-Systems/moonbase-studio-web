import type { Device } from '../models/bridge/contract.generated';

/** Width of the preview Studio asks Bridge for. The editor draws it at most this wide. */
export const BRIDGE_PREVIEW_WIDTH = 960;

/** Frame rate of the preview when the caller does not choose one. Bridge allows up to 60. */
export const BRIDGE_PREVIEW_FPS = 30;

/** A display Bridge listed, ready for the picker. */
export type BridgeDisplayChoice = {
  id: string;
  name: string;
  isDefault: boolean;
  width?: number;
  height?: number;
};

/** The displays among `devices`, in the order Bridge listed them. */
export const bridgeDisplays = (devices: readonly Device[]): BridgeDisplayChoice[] =>
  devices
    .filter((device) => device.kind === 'display')
    .map((device) => ({
      id: device.id,
      name: device.name,
      isDefault: device.isDefault,
      ...(device.video ? { width: device.video.width, height: device.video.height } : {}),
    }));

/**
 * `GET /sources/{sourceId}.mjpeg` on Bridge, or `.rgba` for raw pictures. A Bridge older than the
 * raw stream answers `.rgba` with 404, and the feed falls back to `.mjpeg`.
 */
export const bridgeSourcePreviewUrl = (
  baseUrl: string,
  sourceId: string,
  options: { width?: number; fps?: number; attempt?: number; format?: 'raw' | 'jpeg' } = {},
): string => {
  const extension = options.format === 'raw' ? 'rgba' : 'mjpeg';
  const url = new URL(`/sources/${encodeURIComponent(sourceId)}.${extension}`, baseUrl);
  url.searchParams.set('width', String(options.width ?? BRIDGE_PREVIEW_WIDTH));
  url.searchParams.set('fps', String(options.fps ?? BRIDGE_PREVIEW_FPS));
  if (options.attempt) {
    // The address must change for the browser to open the stream again.
    url.searchParams.set('try', String(options.attempt));
  }
  return url.toString();
};

/** Whether a document screen source can be shown from Bridge: it names a display Bridge lists. */
export const bridgeCanShowScreen = (
  source: { displayId?: string; settings?: { captureTarget?: string } },
  devices: readonly Device[],
): boolean =>
  source.settings?.captureTarget !== 'window' &&
  Boolean(source.displayId) &&
  bridgeDisplays(devices).some((display) => display.id === source.displayId);
