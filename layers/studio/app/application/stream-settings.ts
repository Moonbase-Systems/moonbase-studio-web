import type { ProjectOutputSettings } from '../models/project.domain';
import {
  DEFAULT_STREAM_AUDIO,
  DEFAULT_STREAM_VIDEO,
  type StreamAudioSettings,
  type StreamDestination,
  type StreamVideoSettings,
} from '../models/stream-output.domain';

/** `settings.output` with the defaults Bridge would use for missing parts. */
export type ResolvedStreamSettings = {
  destination: StreamDestination;
  video: StreamVideoSettings;
  audio: StreamAudioSettings;
};

export const resolveStreamSettings = (output: ProjectOutputSettings | undefined): ResolvedStreamSettings => ({
  destination: output?.destination ?? { service: 'custom', url: '', streamKey: '' },
  video: { ...DEFAULT_STREAM_VIDEO, ...output?.video },
  audio: { ...DEFAULT_STREAM_AUDIO, ...output?.audio },
});

/** Why Bridge would refuse `stream.start` with `stream_not_configured`, or `null`. */
export type StreamSettingsIssue = 'missing_destination' | 'missing_url' | 'bad_scheme';

const RTMP_ADDRESS = /^rtmps?:\/\/\S+$/i;

/** Same rule as `StreamSettings::from_project` in Bridge, so the button and Bridge agree. */
export const streamSettingsIssue = (output: ProjectOutputSettings | undefined): StreamSettingsIssue | null => {
  const destination = output?.destination;
  if (!destination) {
    return 'missing_destination';
  }
  const url = destination.url.trim().replace(/\/+$/, '');
  if (!url) {
    return 'missing_url';
  }
  return RTMP_ADDRESS.test(url) ? null : 'bad_scheme';
};

/** An address without a key, as after importing a file: exports leave the key out. */
export const streamKeyMissing = (output: ProjectOutputSettings | undefined): boolean => {
  const destination = output?.destination;
  return Boolean(destination?.url.trim()) && !destination?.streamKey.trim();
};

/** Masks the key for anything shown outside the key field. */
export const maskStreamKey = (key: string): string => (key ? '••••' : '');
