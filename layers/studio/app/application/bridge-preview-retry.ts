/**
 * Where a Bridge preview feed stands. `idle`: paused or not started, no stream open. `connecting`:
 * asking Bridge. `live`: pictures arrive. `busy`: Bridge has too many previews open (503).
 * `missing`: Bridge does not show this source (404). `refused`: Bridge said no (403 and the like).
 * `retrying`: the stream ended or broke and opens again soon.
 */
export type BridgePreviewStatus = 'idle' | 'connecting' | 'live' | 'busy' | 'missing' | 'refused' | 'retrying';

/** What Studio says while a Bridge preview has no picture yet. */
export const bridgePreviewCaptionKey = (
  status: BridgePreviewStatus,
):
  | 'studio.preview.source.busy'
  | 'studio.preview.source.missing'
  | 'studio.preview.source.refused'
  | 'studio.preview.source.loading' => {
  switch (status) {
    case 'busy':
      return 'studio.preview.source.busy';
    case 'missing':
      return 'studio.preview.source.missing';
    case 'refused':
      return 'studio.preview.source.refused';
    default:
      return 'studio.preview.source.loading';
  }
};

/** How one attempt to read a Bridge preview ended. */
export type PreviewAttemptOutcome =
  /** The stream closed or broke. `hadFrames` when it showed a picture first. */
  | { kind: 'ended'; hadFrames: boolean }
  /** `503`: Bridge has too many previews open. `retryAfter` is the header as sent. */
  | { kind: 'busy'; retryAfter: string | null }
  /** `404`: Bridge does not show this source, or has not seen the document change yet. */
  | { kind: 'missing' }
  /** Any other refusal, such as `403` for an origin Bridge does not trust. */
  | { kind: 'refused'; status: number };

/** Wait before the next try after the first, second, third and later failures in a row. */
export const PREVIEW_BACKOFF_MS = [1000, 2000, 5000, 10000] as const;

/** A stream that showed pictures and then closed opens again soon. */
const RECONNECT_MS = 500;
/** A busy Bridge that does not say how long to wait. */
const BUSY_MS = 1000;
/** Spread of the busy wait, so feeds that were refused together do not come back together. */
const BUSY_JITTER_MS = 500;
const REFUSED_MS = 10000;
const MAX_RETRY_AFTER_MS = 30000;

/**
 * `Retry-After` in milliseconds: whole seconds or an HTTP date, clamped to 0–30 s. `null` when
 * the header is missing or unreadable.
 */
export const parseRetryAfterMs = (value: string | null, nowMs: number): number | null => {
  const text = value?.trim();
  if (!text) {
    return null;
  }
  let ms: number;
  if (/^\d+$/.test(text)) {
    ms = Number(text) * 1000;
  } else {
    const at = Date.parse(text);
    if (Number.isNaN(at)) {
      return null;
    }
    ms = at - nowMs;
  }
  return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, ms));
};

const backoff = (failures: number): number =>
  PREVIEW_BACKOFF_MS[Math.min(Math.max(failures, 1) - 1, PREVIEW_BACKOFF_MS.length - 1)]!;

/**
 * Wait before the next attempt. `failures` counts failed attempts in a row, 1 for the first.
 * `jitter` is a random number in [0, 1).
 */
export const previewRetryDelayMs = (
  outcome: PreviewAttemptOutcome,
  failures: number,
  nowMs: number,
  jitter: number,
): number => {
  switch (outcome.kind) {
    case 'ended':
      return outcome.hadFrames ? RECONNECT_MS : backoff(failures);
    case 'busy':
      return (parseRetryAfterMs(outcome.retryAfter, nowMs) ?? BUSY_MS) + Math.round(jitter * BUSY_JITTER_MS);
    case 'missing':
      return backoff(failures);
    case 'refused':
      return REFUSED_MS;
  }
};
