import type { ErrorPayload } from '../models/bridge/contract.generated';
import type { BridgeCommandError } from '../ports/bridge-client';

/** `recording_failed.details.reason` values Studio has a text for. */
export const RECORDING_FAILURE_REASONS = [
  'disk_low',
  'disk_full',
  'folder_unavailable',
  'file_exists',
  'write_failed',
  'not_finalized',
  'encoder_failed',
  'ffmpeg_missing',
  'spawn_failed',
  'start_timeout',
  'profile_invalid',
  'exited',
] as const;

/**
 * `busy` and `no_answer` come from the answer to a command, not from `recording.state`.
 * `unknown` is a reason a newer Bridge may send, or an error without one.
 */
export type RecordingFailureReason = (typeof RECORDING_FAILURE_REASONS)[number] | 'unknown' | 'busy' | 'no_answer';

export type RecordingFailure = {
  reason: RecordingFailureReason;
  /** Encoder that failed, for `encoder_failed`. */
  encoder: string | null;
  /** Free space Bridge measured, for `disk_low`. */
  freeBytes: number | null;
};

const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const fromPayload = (error: ErrorPayload): RecordingFailure => {
  const details = error.details ?? {};
  const raw = details.reason;
  const reason = RECORDING_FAILURE_REASONS.find((known) => known === raw) ?? 'unknown';
  return {
    reason,
    encoder: typeof details.encoder === 'string' ? details.encoder : null,
    freeBytes: asNumber(details.freeBytes),
  };
};

/** What went wrong with the recording, from `recording.state.error`. */
export const recordingFailure = (error: ErrorPayload | null | undefined): RecordingFailure | null =>
  error ? fromPayload(error) : null;

/**
 * Why `recording.start` or `recording.stop` was not accepted. A profile Bridge cannot record is
 * `recording_failed`. `invalid_state` means Bridge is not ready, or another tab was first.
 */
export const recordingCommandFailure = (error: BridgeCommandError): RecordingFailure => {
  if (error.kind !== 'rejected') {
    return { reason: 'no_answer', encoder: null, freeBytes: null };
  }
  if (error.code === 'recording_failed') {
    return fromPayload({ code: error.code, message: error.message, details: error.details });
  }
  return { reason: error.code === 'invalid_state' ? 'busy' : 'unknown', encoder: null, freeBytes: null };
};

const GIB = 1024 ** 3;

/** Free space as gigabytes with one decimal, e.g. `0.8`. The caller picks the decimal sign. */
export const gigabytes = (bytes: number): number => Math.round((bytes / GIB) * 10) / 10;
