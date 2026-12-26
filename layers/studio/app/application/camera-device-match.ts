import type { Device } from '../models/bridge/contract.generated';
import type { SourceId } from '../models/ids.domain';
import type { CameraSource, Source } from '../models/source.domain';

/** A camera the browser lists. The label is empty until the page has camera permission. */
export type BrowserCamera = { deviceId: string; label: string };

/** A browser camera id swapped for the Bridge camera with the same name (D8). */
export type CameraDeviceReplacement = { sourceId: SourceId; fromDeviceId: string; deviceId: string; name?: string };

export type CameraMatchOutcome =
  | { kind: 'match'; device: Device }
  | { kind: 'none' }
  | { kind: 'ambiguous'; deviceIds: string[] };

/** Chrome adds the USB vendor and product ids, e.g. "Logitech C270 (046d:0825)". */
const USB_ID_SUFFIX = /\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i;

/** Lower case, trimmed, single spaces, without Chrome's "(vid:pid)" suffix. */
export const normalizeCameraLabel = (label: string): string =>
  label.replace(USB_ID_SUFFIX, '').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * A Bridge camera id: a Media Foundation symbolic link (`\\?\…`), a V4L2 path (`/dev/…`) or a camera
 * of a simulated studio (`sim:…`). Never matched by name.
 */
export const isBridgeCameraId = (id: string): boolean =>
  id.startsWith('\\\\?\\') || id.startsWith('/dev/') || id.startsWith('sim:');

/** One match attempt per source and browser id. */
export const cameraMatchKey = (sourceId: SourceId, deviceId: string): string => `${sourceId}\u0000${deviceId}`;

/** The Bridge camera whose name equals `label` after normalization. An empty label matches nothing. */
export const matchBridgeCamera = (label: string, devices: readonly Device[]): CameraMatchOutcome => {
  const wanted = normalizeCameraLabel(label);
  if (!wanted) {
    return { kind: 'none' };
  }
  const found = devices.filter((device) => device.kind === 'camera' && normalizeCameraLabel(device.name) === wanted);
  if (found.length === 1) {
    return { kind: 'match', device: found[0]! };
  }
  return found.length === 0 ? { kind: 'none' } : { kind: 'ambiguous', deviceIds: found.map((device) => device.id) };
};

/** Camera sources with a browser id Bridge does not list, not tried yet. */
export const camerasToMatch = (
  sources: readonly Source[],
  devices: readonly Device[],
  tried: ReadonlySet<string>,
): CameraSource[] =>
  sources.filter(
    (source): source is CameraSource =>
      source.type === 'camera' &&
      Boolean(source.deviceId) &&
      !isBridgeCameraId(source.deviceId!) &&
      !devices.some((device) => device.kind === 'camera' && device.id === source.deviceId) &&
      !tried.has(cameraMatchKey(source.id, source.deviceId!)),
  );

/**
 * Bridge cameras for the sources picked without Bridge. The name comes from the browser's list for
 * that id, or from the source name when the browser gives none. The source takes the Bridge name
 * only when the operator did not rename it.
 */
export const planCameraMatches = (input: {
  sources: readonly Source[];
  devices: readonly Device[];
  browserCameras: readonly BrowserCamera[];
  tried: ReadonlySet<string>;
}): { replacements: CameraDeviceReplacement[]; unresolved: Map<SourceId, 'none' | 'ambiguous'> } => {
  const replacements: CameraDeviceReplacement[] = [];
  const unresolved = new Map<SourceId, 'none' | 'ambiguous'>();
  for (const source of camerasToMatch(input.sources, input.devices, input.tried)) {
    const fromDeviceId = source.deviceId!;
    const browserLabel = input.browserCameras.find((camera) => camera.deviceId === fromDeviceId && camera.label)?.label;
    const label = browserLabel ?? source.name;
    const outcome = matchBridgeCamera(label, input.devices);
    if (outcome.kind !== 'match') {
      unresolved.set(source.id, outcome.kind);
      continue;
    }
    const keepsLabel = normalizeCameraLabel(source.name) === normalizeCameraLabel(label);
    replacements.push({
      sourceId: source.id,
      fromDeviceId,
      deviceId: outcome.device.id,
      ...(keepsLabel ? { name: outcome.device.name } : {}),
    });
  }
  return { replacements, unresolved };
};
