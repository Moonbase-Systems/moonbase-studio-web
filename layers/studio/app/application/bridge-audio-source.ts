import type { AudioChannel } from '../models/audio.domain';
import type { SourceError } from '../models/bridge/contract.generated';
import { type AudioSource, BROWSER_TAB_AUDIO_DEVICE_ID, type Source } from '../models/source.domain';

/** Why a source is silent on Program, from Bridge's `source.error`. Each has a note. */
export type BridgeAudioIssue =
  | 'lost'
  | 'busy'
  | 'denied'
  | 'system'
  | 'systemFailed'
  | 'tab'
  | 'unsupported'
  | 'fileMissing'
  | 'fileBroken'
  | 'failed';

const KNOWN_CODES = new Set([
  'device_lost',
  'device_busy',
  'permission_denied',
  'asset_missing',
  'decode_failed',
  'unsupported',
]);

/** The note for Bridge's open error of an audio source, or null without one. */
export const bridgeAudioIssue = (source: AudioSource, error: SourceError | undefined): BridgeAudioIssue | null => {
  if (!error) {
    return null;
  }
  // A system source has no device to unplug: when Bridge cannot capture it, the whole channel is silent.
  if (source.deviceId === 'system' && (error.code === 'device_lost' || !KNOWN_CODES.has(error.code))) {
    return 'systemFailed';
  }
  switch (error.code) {
    case 'device_lost':
      return 'lost';
    case 'device_busy':
      return 'busy';
    case 'permission_denied':
      return 'denied';
    case 'asset_missing':
      return 'fileMissing';
    case 'decode_failed':
      return 'fileBroken';
    case 'unsupported':
      if (source.deviceId === 'system') {
        return 'system';
      }
      return source.deviceId === BROWSER_TAB_AUDIO_DEVICE_ID ? 'tab' : 'unsupported';
    default:
      return 'failed';
  }
};

export type BridgeMicrophoneStatus = 'available' | 'active' | 'disconnected' | 'start-error';

/**
 * What a picker says about a microphone while Bridge mixes. A device no channel uses is only
 * available. One a channel uses is active until Bridge reports an error for it: `device_lost` is
 * disconnected, anything else a start error.
 */
export const bridgeMicrophoneStatus = (input: {
  deviceId: string;
  sources: readonly Source[];
  channels: readonly AudioChannel[];
  errors: Readonly<Record<string, SourceError>>;
}): BridgeMicrophoneStatus => {
  const used = input.sources.filter(
    (source) =>
      source.type === 'audio' &&
      source.deviceId === input.deviceId &&
      input.channels.some((channel) => channel.sourceIds.includes(source.id)),
  );
  if (used.length === 0) {
    return 'available';
  }
  const errors = used.map((source) => input.errors[source.id]).filter((error): error is SourceError => Boolean(error));
  if (errors.length === 0) {
    return 'active';
  }
  return errors.some((error) => error.code === 'device_lost') ? 'disconnected' : 'start-error';
};
