import type { Device } from '../models/bridge/contract.generated';

/** Width of the preview Studio asks Bridge for. The editor draws it at most this wide. */
export const BRIDGE_PREVIEW_WIDTH = 960;

/** Frame rate of the preview. Bridge allows up to 30; the editor does not need more. */
export const BRIDGE_PREVIEW_FPS = 15;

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

/** `GET /sources/{sourceId}.mjpeg` on Bridge. */
export const bridgeSourcePreviewUrl = (
  baseUrl: string,
  sourceId: string,
  options: { width?: number; fps?: number; attempt?: number } = {},
): string => {
  const url = new URL(`/sources/${encodeURIComponent(sourceId)}.mjpeg`, baseUrl);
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
