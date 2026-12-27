import type { Device } from '../models/bridge/contract.generated';
import type { SourceId } from '../models/ids.domain';
import { type AudioSource, BROWSER_TAB_AUDIO_DEVICE_ID, type Source } from '../models/source.domain';
import type { BridgeAudioKind } from './bridge-audio';
import { normalizeCameraLabel } from './camera-device-match';

/** An audio device the browser lists. The label is empty until the page has microphone permission. */
export type BrowserAudioDevice = { deviceId: string; label: string };

/** A browser microphone id swapped for the Bridge input with the same name (D8). The name stays. */
export type AudioDeviceReplacement = { sourceId: SourceId; fromDeviceId: string; deviceId: string };

export type AudioMatchOutcome =
  | { kind: 'match'; device: Device }
  | { kind: 'none' }
  | { kind: 'ambiguous'; deviceIds: string[] };

/** Chrome's virtual entries that follow the system default. Their label is "Default - <name>". */
const VIRTUAL_IDS = new Set(['default', 'communications']);

/** Ids that never come from a device list: system audio and the Studio tab. */
const NOT_DEVICES = new Set(['system', BROWSER_TAB_AUDIO_DEVICE_ID]);

/** A Windows MMDevice endpoint id: `{0.0.1.00000000}.{guid}` (capture) or `{0.0.0.…}` (render). */
const MMDEVICE_ID = /^\{0\.0\.[01]\.[0-9a-f]{8}\}\.\{[0-9a-f-]{36}\}$/i;

/** A Bridge audio id, real or of a simulated studio (`sim:…`). Never matched by name. */
export const isBridgeAudioId = (id: string): boolean => MMDEVICE_ID.test(id) || id.startsWith('sim:');

/** One match attempt per source and browser id. */
export const audioMatchKey = (sourceId: SourceId, deviceId: string): string => `${sourceId}\u0000${deviceId}`;

/**
 * The device name in a browser label. Chrome's `default` and `communications` entries carry a
 * localized prefix ("Default - ", "Domyślne - "): everything up to the first " - " goes.
 */
export const browserAudioLabel = (deviceId: string, label: string): string => {
  if (!VIRTUAL_IDS.has(deviceId)) {
    return label;
  }
  const cut = label.indexOf(' - ');
  return cut >= 0 ? label.slice(cut + 3) : '';
};

/**
 * Bridge devices of `kind` whose name equals `label` after normalization. With an empty label and
 * `preferDefault`, the device Bridge marks as default.
 */
export const matchBridgeAudio = (
  label: string,
  kind: BridgeAudioKind,
  devices: readonly Device[],
  options: { preferDefault?: boolean } = {},
): AudioMatchOutcome => {
  const wanted = normalizeCameraLabel(label);
  const ofKind = devices.filter((device) => device.kind === kind);
  const found = wanted
    ? ofKind.filter((device) => normalizeCameraLabel(device.name) === wanted)
    : options.preferDefault
      ? ofKind.filter((device) => device.isDefault)
      : [];
  if (found.length === 1) {
    return { kind: 'match', device: found[0]! };
  }
  return found.length === 0 ? { kind: 'none' } : { kind: 'ambiguous', deviceIds: found.map((device) => device.id) };
};

/** Microphone sources with a browser id Bridge does not list, not tried yet. */
export const microphonesToMatch = (
  sources: readonly Source[],
  devices: readonly Device[],
  tried: ReadonlySet<string>,
): AudioSource[] =>
  sources.filter(
    (source): source is AudioSource =>
      source.type === 'audio' &&
      Boolean(source.deviceId) &&
      !NOT_DEVICES.has(source.deviceId!) &&
      !isBridgeAudioId(source.deviceId!) &&
      !devices.some((device) => device.kind === 'audio_input' && device.id === source.deviceId) &&
      !tried.has(audioMatchKey(source.id, source.deviceId!)),
  );

/**
 * Bridge inputs for microphones picked without Bridge. The name comes from the browser's list for
 * that id, or from the source name when the browser gives none. Source names never change: they
 * are short channel names.
 */
export const planAudioMatches = (input: {
  sources: readonly Source[];
  devices: readonly Device[];
  browserInputs: readonly BrowserAudioDevice[];
  tried: ReadonlySet<string>;
}): { replacements: AudioDeviceReplacement[]; unresolved: Map<SourceId, 'none' | 'ambiguous'> } => {
  const replacements: AudioDeviceReplacement[] = [];
  const unresolved = new Map<SourceId, 'none' | 'ambiguous'>();
  for (const source of microphonesToMatch(input.sources, input.devices, input.tried)) {
    const fromDeviceId = source.deviceId!;
    const browserLabel = input.browserInputs.find((item) => item.deviceId === fromDeviceId && item.label)?.label;
    // Chrome's `default` entry without a label still means "the system default".
    const fallback = fromDeviceId === 'default' ? '' : source.name;
    const label = browserLabel === undefined ? fallback : browserAudioLabel(fromDeviceId, browserLabel);
    const outcome = matchBridgeAudio(label, 'audio_input', input.devices, {
      preferDefault: fromDeviceId === 'default',
    });
    if (outcome.kind !== 'match') {
      unresolved.set(source.id, outcome.kind);
      continue;
    }
    replacements.push({ sourceId: source.id, fromDeviceId, deviceId: outcome.device.id });
  }
  return { replacements, unresolved };
};

/** The one real browser device whose label equals `name`, or null. Chrome's virtual entries are skipped. */
const browserDeviceNamed = (name: string, browser: readonly BrowserAudioDevice[]): string | null => {
  const wanted = normalizeCameraLabel(name);
  if (!wanted) {
    return null;
  }
  const found = browser.filter(
    (item) => !VIRTUAL_IDS.has(item.deviceId) && normalizeCameraLabel(item.label) === wanted,
  );
  return found.length === 1 ? found[0]!.deviceId : null;
};

/**
 * Until stage 9 the browser plays the sound: the browser microphone with the same name as the
 * Bridge input `deviceId` (or as `fallbackName` when Bridge does not list it). Null without one match.
 */
export const browserInputFor = (input: {
  deviceId: string;
  fallbackName: string;
  devices: readonly Device[];
  browserInputs: readonly BrowserAudioDevice[];
}): string | null => {
  const listed = input.devices.find((device) => device.kind === 'audio_input' && device.id === input.deviceId);
  return browserDeviceNamed(listed?.name ?? input.fallbackName, input.browserInputs);
};

/**
 * The browser output for the monitor: the one with the same name as the Bridge output. `''` (the
 * system output) without a setting, without that output on Bridge's list, or without one match.
 */
export const browserOutputFor = (
  monitorDeviceId: string | undefined,
  devices: readonly Device[],
  browserOutputs: readonly BrowserAudioDevice[],
): string => {
  if (!monitorDeviceId) {
    return '';
  }
  const listed = devices.find((device) => device.kind === 'audio_output' && device.id === monitorDeviceId);
  return listed ? (browserDeviceNamed(listed.name, browserOutputs) ?? '') : '';
};

/** Why an audio source has no microphone in Studio. */
export type AudioSourceIssue = 'needsBridge' | 'missing' | 'ambiguous' | 'bridgeOnly';

/**
 * The note a microphone source needs, or null. `bridgeOnly` says the browser has no microphone to
 * mirror this source's Bridge id.
 */
export const audioSourceIssue = (input: {
  source: AudioSource;
  devices: readonly Device[];
  bridgeListsInputs: boolean;
  matchIssue: 'none' | 'ambiguous' | undefined;
  bridgeOnly: boolean;
}): AudioSourceIssue | null => {
  const { deviceId } = input.source;
  if (!deviceId || NOT_DEVICES.has(deviceId)) {
    return null;
  }
  if (isBridgeAudioId(deviceId)) {
    if (!input.bridgeListsInputs) {
      return input.bridgeOnly ? 'needsBridge' : null;
    }
    if (!input.devices.some((device) => device.kind === 'audio_input' && device.id === deviceId)) {
      return 'missing';
    }
    return input.bridgeOnly ? 'bridgeOnly' : null;
  }
  if (!input.bridgeListsInputs || !input.matchIssue) {
    return null;
  }
  return input.matchIssue === 'ambiguous' ? 'ambiguous' : 'missing';
};
