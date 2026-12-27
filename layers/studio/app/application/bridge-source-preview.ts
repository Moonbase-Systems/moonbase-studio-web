import type { Device } from '../models/bridge/contract.generated';
import type { ScreenSource, Source } from '../models/source.domain';
import { isPortalScreen } from './bridge-portal';
import { BRIDGE_WINDOW_PREFIX } from './bridge-window';

/** Width of the preview Studio asks Bridge for. The editor draws it at most this wide. */
export const BRIDGE_PREVIEW_WIDTH = 960;

/** Frame rate of the preview when the caller does not choose one. Bridge allows up to 60. */
export const BRIDGE_PREVIEW_FPS = 30;

/** Bridge opens at most this many source previews at once (`--max-previews`). JPEG and raw count together. */
export const MAX_BRIDGE_PREVIEWS = 8;

/** The kinds of source Bridge can show a preview of. */
export type BridgePreviewKind = 'screen' | 'window' | 'camera';

/**
 * What the connected Bridge offers: source previews at all, and which kinds it captures.
 * `portal`: screens and windows are picked in the system dialog (`screen_pick`, Linux).
 */
export type BridgePreviewSupport = { preview: boolean; kinds: readonly BridgePreviewKind[]; portal?: boolean };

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

/**
 * The device Bridge shows for `source`: `display:<id>`, the window id itself (`window:…`), or
 * `camera:<id>`. `null` when Bridge cannot show it: previews are off, the kind is not captured, or
 * the device is not in Bridge's list. Windows are not in `devices.changed`, so a window id is not
 * checked against a list: Bridge finds the window itself (D4). A `portal:` id is not listed either,
 * and only a Bridge with the system dialog can show it.
 */
export const bridgePreviewKey = (
  source: Source,
  devices: readonly Device[],
  support: BridgePreviewSupport,
): string | null => {
  if (!support.preview) {
    return null;
  }
  if (source.type === 'screen' && source.displayId && (support.portal || isPortalScreen(source.displayId))) {
    return support.portal &&
      isPortalScreen(source.displayId) &&
      support.kinds.includes(source.settings?.captureTarget === 'window' ? 'window' : 'screen')
      ? source.displayId
      : null;
  }
  if (source.type === 'screen' && source.settings?.captureTarget === 'window') {
    return support.kinds.includes('window') && source.displayId?.startsWith(BRIDGE_WINDOW_PREFIX)
      ? source.displayId
      : null;
  }
  if (source.type === 'screen' && support.kinds.includes('screen')) {
    if (!source.displayId) {
      return null;
    }
    const listed = devices.some((device) => device.kind === 'display' && device.id === source.displayId);
    return listed ? `display:${source.displayId}` : null;
  }
  if (source.type === 'camera' && support.kinds.includes('camera')) {
    if (!source.deviceId) {
      return null;
    }
    const listed = devices.some((device) => device.kind === 'camera' && device.id === source.deviceId);
    return listed ? `camera:${source.deviceId}` : null;
  }
  return null;
};

/**
 * What a screen source names: nothing yet, a display Bridge lists, one Bridge does not see now, a
 * window (whose state comes from `source.error`, not from a list), a pick made in the system dialog
 * (`portal`), or one made on another system (`elsewhere`).
 */
export type BridgeScreenPick = 'unset' | 'listed' | 'missing' | 'window' | 'portal' | 'elsewhere';

/** `picksInSystem`: this Bridge has `screen_pick`, so only `portal:` ids mean something to it. */
export const bridgeScreenPick = (
  source: ScreenSource | null,
  devices: readonly Device[],
  picksInSystem = false,
): BridgeScreenPick => {
  if (!source?.displayId) {
    return 'unset';
  }
  if (isPortalScreen(source.displayId)) {
    return picksInSystem ? 'portal' : 'elsewhere';
  }
  if (picksInSystem) {
    return 'elsewhere';
  }
  if (source.settings?.captureTarget === 'window') {
    return 'window';
  }
  return devices.some((device) => device.kind === 'display' && device.id === source.displayId) ? 'listed' : 'missing';
};
