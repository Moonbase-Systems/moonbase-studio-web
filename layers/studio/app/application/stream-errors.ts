import type { ErrorPayload } from '../models/bridge/contract.generated';

/** `output_failed.details.reason` values Studio has a text for. */
export const RTMP_FAILURE_REASONS = [
  'ffmpeg_missing',
  'spawn_failed',
  'connect_timeout',
  'host_not_found',
  'connection_refused',
  'auth_failed',
  'encoder_failed',
  'exited',
] as const;

export type RtmpFailureReason = (typeof RTMP_FAILURE_REASONS)[number] | 'unknown';

export type RtmpFailure = {
  reason: RtmpFailureReason;
  /** Encoder that failed, for `encoder_failed`. */
  encoder: string | null;
};

/** What went wrong with the publication, from `rtmp.state.error`. A newer Bridge may send other reasons. */
export const rtmpFailure = (error: ErrorPayload | null | undefined): RtmpFailure | null => {
  if (!error) {
    return null;
  }
  const details = error.details ?? {};
  const raw = details.reason;
  const reason = RTMP_FAILURE_REASONS.find((known) => known === raw) ?? 'unknown';
  const encoder = typeof details.encoder === 'string' ? details.encoder : null;
  return { reason, encoder };
};
