import type { BenchmarkResult, BenchmarkStatePayload } from '../models/bridge/contract.generated';
import type { BridgeCommandError } from '../ports/bridge-client';
import type { BenchmarkInput } from './stream-recommendation';

/**
 * A finished measurement is used again for one day. Bridge keeps it in memory only, so a restart
 * or another computer never brings one. A day is long enough to cover a break and short enough
 * that the heat, the driver or the load of another day does not hide behind an old number.
 */
export const MEASUREMENT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** A clock that runs a little ahead of Bridge's is not a reason to measure again. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;

/** Seconds a run takes for one encoder: two sizes of about 4.5 s. The renderer takes about 2 s. */
const SECONDS_PER_ENCODER = 9;
const SECONDS_FOR_RENDER = 2;
/** Start-up of the first encoder and the end of the run. */
const SECONDS_OVERHEAD = 1;
const ROUND_TO_SECONDS = 5;

/** What the operator is told the run takes, rounded up to 5 s. Bridge stops it after 60 s. */
export const estimatedSeconds = (encoderCount: number): number => {
  const seconds = SECONDS_FOR_RENDER + SECONDS_PER_ENCODER * Math.max(encoderCount, 1) + SECONDS_OVERHEAD;
  return Math.min(60, Math.ceil(seconds / ROUND_TO_SECONDS) * ROUND_TO_SECONDS);
};

export type MeasurementVerdict = 'usable' | 'too_old' | 'other_card' | 'empty';

/**
 * Whether a result Bridge still holds can be used without measuring again. It must carry numbers,
 * come from the card the renderer uses now, and be less than a day old.
 */
export const checkMeasurement = (
  result: BenchmarkResult | null | undefined,
  now: { adapter: string | null; at: number },
): MeasurementVerdict => {
  if (!result || result.render.length === 0 || !result.encoders.some((entry) => entry.samples.length > 0)) {
    return 'empty';
  }
  if (result.adapter !== now.adapter) {
    return 'other_card';
  }
  const age = now.at - Date.parse(result.measuredAt);
  return Number.isFinite(age) && age >= -CLOCK_SKEW_MS && age <= MEASUREMENT_MAX_AGE_MS ? 'usable' : 'too_old';
};

/** When a measurement was taken, as the operator reads it. An unreadable time is shown as it came. */
export const formatMeasuredAt = (measuredAt: string, locale: string): string => {
  const at = new Date(measuredAt);
  return Number.isNaN(at.getTime())
    ? measuredAt
    : at.toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });
};

/** The rules read the numbers as Bridge sends them. Only the text for the logs is dropped. */
export const benchmarkInputOf = (result: BenchmarkResult): BenchmarkInput => ({
  render: result.render.map(({ width, height, fps }) => ({ width, height, fps })),
  encoders: result.encoders.map((entry) => ({
    id: entry.id,
    samples: entry.samples.map(({ width, height, fps }) => ({ width, height, fps })),
  })),
});

/**
 * What the operator is told when a run did not give a result. Each has its own text.
 * `lost`: Bridge went away, or no Studio was left for it. `offline`: no Bridge now and no run was lost.
 */
export const MEASURE_OUTCOMES = [
  'stopped',
  'stream_started',
  'recording_started',
  'timed_out',
  'render_failed',
  'encoders_failed',
  'stream_active',
  'recording_active',
  'benchmark_active',
  'lost',
  'offline',
  'failed',
] as const;

export type MeasureOutcome = (typeof MEASURE_OUTCOMES)[number];

/** A reason a newer Bridge may add reads as a general failure. */
export const endedOutcome = (state: BenchmarkStatePayload): MeasureOutcome => {
  if (state.state === 'cancelled') {
    switch (state.reason) {
      case 'user':
        return 'stopped';
      case 'stream_started':
      case 'recording_started':
        return state.reason;
      case 'no_clients':
        return 'lost';
      default:
        return 'failed';
    }
  }
  switch (state.reason) {
    case 'timed_out':
    case 'render_failed':
    case 'encoders_failed':
      return state.reason;
    default:
      return 'failed';
  }
};

/** Why `benchmark.start` was refused. Without an answer there is nothing more to say than "failed". */
export const refusedOutcome = (error: BridgeCommandError): MeasureOutcome => {
  if (error.kind === 'not-connected') {
    return 'lost';
  }
  if (error.kind === 'rejected' && error.code === 'invalid_state') {
    const reason = error.details?.reason;
    if (reason === 'stream_active' || reason === 'recording_active' || reason === 'benchmark_active') {
      return reason;
    }
  }
  return 'failed';
};

export type MeasurePhase =
  | { kind: 'ready' }
  /** `start` is sent or accepted, and the first state has not arrived. */
  | { kind: 'starting' }
  | { kind: 'running'; progress: NonNullable<BenchmarkStatePayload['progress']> | null }
  /** A stream or a recording is on, so Bridge would refuse. */
  | { kind: 'blocked'; by: 'stream' | 'recording' }
  | { kind: 'ended'; outcome: MeasureOutcome }
  /** This tab's run finished with a result. The dialog goes on to the result. */
  | { kind: 'completed' };

export type MeasureInput = {
  /** Bridge is connected and advertises the feature. */
  available: boolean;
  /** The newest `benchmark.state`. */
  state: BenchmarkStatePayload | null;
  /**
   * The state that was the newest when this attempt began. Anything else that is not `running` is
   * this attempt's end, because Bridge repeats an old result to every new socket. `null` once a
   * run was seen running.
   */
  baseline: BenchmarkStatePayload | null;
  /** This tab started a run, or saw one running, since it opened the step. */
  engaged: boolean;
  /** `start` was sent and not answered. */
  sending: boolean;
  /** `start` was accepted. */
  accepted: boolean;
  refused: MeasureOutcome | null;
  blockedBy: 'stream' | 'recording' | null;
};

/**
 * What the measuring step shows. A state that was already there when the step opened is old news
 * and only a state after this attempt counts, so a result or a `cancelled` from last week never
 * reads as the outcome of the run the operator is about to start.
 */
export const measurePhase = (input: MeasureInput): MeasurePhase => {
  const { state } = input;
  if (!input.available) {
    return { kind: 'ended', outcome: input.engaged ? 'lost' : 'offline' };
  }
  if (state?.state === 'running') {
    return { kind: 'running', progress: state.progress ?? null };
  }
  if (input.sending) {
    return { kind: 'starting' };
  }
  if (input.refused) {
    return { kind: 'ended', outcome: input.refused };
  }
  if (input.engaged && state && state !== input.baseline) {
    if (state.state === 'completed' && state.result) {
      return { kind: 'completed' };
    }
    if (state.state === 'cancelled' || state.state === 'failed') {
      return { kind: 'ended', outcome: endedOutcome(state) };
    }
  }
  if (input.engaged && input.accepted && state === input.baseline) {
    return { kind: 'starting' };
  }
  return input.blockedBy ? { kind: 'blocked', by: input.blockedBy } : { kind: 'ready' };
};
