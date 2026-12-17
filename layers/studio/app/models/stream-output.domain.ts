/**
 * Where and how Bridge publishes the program (FR-02). Stored in `settings.output`.
 *
 * The frame size and rate are not here: the stream uses `settings.outputProfile`. Bridge reads
 * the same defaults when a field is missing (`bridge-project`, `settings.rs`).
 */

export const STREAM_SERVICES = ['custom', 'youtube', 'twitch'] as const;

export type StreamService = (typeof STREAM_SERVICES)[number];

export type StreamDestination = {
  /** Service the address was picked for. Only Studio uses it. */
  service: StreamService;
  /** `rtmp://` or `rtmps://`, without the key. */
  url: string;
  /** Appended to the address by Bridge. May be empty. Never logged. */
  streamKey: string;
};

export type StreamVideoSettings = {
  bitrateKbps: number;
  /** `auto`, or an encoder id from Bridge `capabilities.encoders`. */
  encoder: string;
  keyframeIntervalSec: number;
};

export type StreamAudioSettings = {
  bitrateKbps: number;
};

export const AUTO_ENCODER = 'auto';

export const DEFAULT_STREAM_VIDEO: StreamVideoSettings = {
  bitrateKbps: 4500,
  encoder: AUTO_ENCODER,
  keyframeIntervalSec: 2,
};

export const DEFAULT_STREAM_AUDIO: StreamAudioSettings = { bitrateKbps: 160 };

/** Ingest address a service suggests. The operator may change it. */
export const STREAM_SERVICE_URL: Record<StreamService, string> = {
  custom: '',
  youtube: 'rtmp://a.rtmp.youtube.com/live2',
  twitch: 'rtmp://live.twitch.tv/app',
};

export const STREAM_LIMITS = {
  urlMaxLength: 2048,
  keyMaxLength: 512,
  videoBitrateKbps: { min: 100, max: 100_000 },
  audioBitrateKbps: { min: 32, max: 512 },
  keyframeIntervalSec: { min: 0.5, max: 20 },
} as const;
