/**
 * The canvas film follows the sound Bridge plays (contract 1.12 `positionMs`). Two small pure
 * steps, both fed by each `audio.levels` and never by a timer:
 *
 * - the film clock turns the positions that arrive into "where the sound is now" in the tab's own
 *   `performance.now()` time, whatever the delay of each event;
 * - the sync step compares that with the `<video>` and says which playback rate to use, or that
 *   one seek is worth it. Rate first: a seek is a visible jump.
 *
 * No Vue here: the state is plain and replaced on each step, so nothing is reactive at 15 Hz.
 */

/** A position is the newest known one, so a delay only lowers `positionMs - now`: keep the top. */
export const CLOCK_WINDOW_MS = 2000;
/** No position for this long: the old clock tells nothing. */
export const CLOCK_GAP_MS = 500;
/** A position this far below the previous one is a new run (loop, restart), not noise. */
export const CLOCK_STEP_BACK_MS = 50;
/** Readings this far below the estimate, three in a row and close together, move the estimate. */
export const CLOCK_LOW_MARGIN_MS = 25;
export const CLOCK_LOW_COUNT = 3;
export const CLOCK_LOW_SPREAD_MS = 10;

type ClockSample = { at: number; offset: number };

export type FilmClockState = {
  /** `positionMs - arrival time` of the readings of the last `CLOCK_WINDOW_MS`. */
  readonly samples: readonly ClockSample[];
  /** The estimate: the largest offset in the window. */
  readonly offsetMs: number;
  readonly lastPositionMs: number;
  readonly lastAt: number;
  /** The newest readings that were far below the estimate. */
  readonly low: readonly ClockSample[];
};

const fresh = (positionMs: number, now: number): FilmClockState => {
  const offset = positionMs - now;
  return { samples: [{ at: now, offset }], offsetMs: offset, lastPositionMs: positionMs, lastAt: now, low: [] };
};

const largest = (samples: readonly ClockSample[]): number =>
  samples.reduce((top, s) => Math.max(top, s.offset), -Infinity);

/**
 * The clock after one more position. A position is read when Bridge sends it and arrives later by
 * an unknown delay, so `positionMs - now` is always too low by that delay. The largest value over
 * `CLOCK_WINDOW_MS` is the one with the least delay. The window starts again when the position
 * steps back (loop seam, restart) or after a gap.
 */
export const stepFilmClock = (state: FilmClockState | null, positionMs: number, now: number): FilmClockState => {
  if (!state || now - state.lastAt > CLOCK_GAP_MS || positionMs < state.lastPositionMs - CLOCK_STEP_BACK_MS) {
    return fresh(positionMs, now);
  }
  const offset = positionMs - now;
  const kept = state.samples.filter((sample) => now - sample.at <= CLOCK_WINDOW_MS);
  const before = largest(kept);
  const reading: ClockSample = { at: now, offset };
  let low: readonly ClockSample[] = [];
  if (offset < before - CLOCK_LOW_MARGIN_MS) {
    low = [...state.low, reading].slice(-CLOCK_LOW_COUNT);
    if (low.length === CLOCK_LOW_COUNT) {
      const top = largest(low);
      const bottom = Math.min(...low.map((sample) => sample.offset));
      if (top - bottom <= CLOCK_LOW_SPREAD_MS) {
        // The sound really moved earlier (a changed latency): the old readings are wrong now.
        return { samples: low, offsetMs: top, lastPositionMs: positionMs, lastAt: now, low: [] };
      }
    }
  }
  const samples = [...kept, reading];
  return { samples, offsetMs: Math.max(before, offset), lastPositionMs: positionMs, lastAt: now, low };
};

/** Where Bridge's sound is at `now` (this tab's `performance.now()`), in milliseconds. */
export const filmPositionAt = (state: FilmClockState, now: number): number => now + state.offsetMs;

/** Above this error the controller starts using the rate, below `STOP` it lets go. */
export const SYNC_START_MS = 20;
export const SYNC_STOP_MS = 8;
export const SYNC_MAX_RATE_DELTA = 0.1;
/** A seek only above this error, on two readings in a row. */
export const SYNC_SEEK_MS = 200;
export const SYNC_SEEK_READINGS = 2;
/**
 * A film that has just started (Play, Restart, a reload, a new file) is not in step yet. Until it
 * is within `SYNC_SETTLED_MS` it catches up fast: the gentle rate would need seconds, and a speed
 * that is off for a moment at the start is not noticed. The rate is also exact, while a seek lands
 * up to hundreds of milliseconds off, so a seek is only for what the fast rate cannot do in a second.
 */
export const SYNC_SETTLED_MS = 40;
/** In step means this many readings in a row: one good reading may be a film that stands still. */
export const SYNC_SETTLED_READINGS = 5;
export const SYNC_START_SEEK_MS = 500;
export const SYNC_START_RATE_DELTA = 0.5;
export const SYNC_START_GAIN = 3;
export const SYNC_COOLDOWN_MS = 1500;
export const SYNC_USELESS_COOLDOWN_MS = 10_000;
export const SYNC_USELESS_LIMIT = 3;
export const SYNC_LEAD_START_MS = 120;
export const SYNC_LEAD_MAX_MS = 600;
/** The first seek into a new file takes far longer than the next ones: one seek teaches this much. */
export const SYNC_LEAD_STEP_MS = 100;
/** A once film is not sought this close to its end. */
export const SYNC_END_GUARD_MS = 300;
/**
 * A browser reports `seeked` before the film moves again (half a second was measured). Only after
 * this long does the place of the film say anything about the seek.
 */
export const SYNC_AFTER_SEEK_MS = 400;
/** A seek that did not report `seeked` by now is forgotten. */
export const SYNC_SEEK_TIMEOUT_MS = 3000;

export type FilmSyncState = {
  /** How far ahead of the target a seek aims, for what the browser needs to land. Learned. */
  readonly lead: number;
  /** Inside the dead band the rate stays 1; this is the hysteresis. */
  readonly correcting: boolean;
  /** The film was in step since it started: from now on corrections are gentle. */
  readonly settled: boolean;
  /** Readings in a row within `SYNC_SETTLED_MS`, until it is settled. */
  readonly calmReadings: number;
  /** Readings in a row above the seek limit. */
  readonly bigReadings: number;
  readonly cooldownUntil: number;
  /** When the seek in progress was asked, until its `seeked` comes. */
  readonly seekAskedAt: number | null;
  /** Seeks in a row that ended further than `SYNC_SEEK_MS` from the target. */
  readonly useless: number;
};

export const idleFilmSync = (lead: number = SYNC_LEAD_START_MS): FilmSyncState => ({
  lead,
  correcting: false,
  settled: false,
  calmReadings: 0,
  bigReadings: 0,
  cooldownUntil: 0,
  seekAskedAt: null,
  useless: 0,
});

/**
 * The film is left alone for a moment (it seeks, buffers, is held, the tab is hidden): the
 * correction in progress ends, but a seek that is under way, its cooldown and the lead remain.
 */
export const restFilmSync = (state: FilmSyncState): FilmSyncState => ({ ...state, correcting: false, bigReadings: 0 });

export type FilmSyncInput = {
  /** Where Bridge's sound is now. */
  targetMs: number;
  /** `currentTime` of the film, in milliseconds. */
  currentMs: number;
  /** Finite and positive: the transport lets go of a film without a known length. */
  durationMs: number;
  loop: boolean;
  now: number;
  /** When the film's last `seeked` came, `performance.now()` time. */
  seekedAt: number | null;
};

export type FilmSyncResult = { state: FilmSyncState; rate: number; seekToMs: number | null };

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** The shortest way from the film to the target: around the loop when the film loops. */
export const filmError = (targetMs: number, currentMs: number, durationMs: number, loop: boolean): number => {
  const raw = targetMs - currentMs;
  if (!loop) {
    return raw;
  }
  const wrapped = ((((raw + durationMs / 2) % durationMs) + durationMs) % durationMs) - durationMs / 2;
  return wrapped;
};

/**
 * One reading of the controller. The result's `rate` is always the rate to hold (1 inside the dead
 * band); `seekToMs` is set for the one reading that should seek. After the seek the state waits for
 * `seeked`, learns half of the error that is left as the new lead, and rests for the cooldown.
 */
export const stepFilmSync = (state: FilmSyncState, input: FilmSyncInput): FilmSyncResult => {
  const { targetMs, currentMs, durationMs, loop, now, seekedAt } = input;
  const error = filmError(targetMs, currentMs, durationMs, loop);
  let next = state;

  if (next.seekAskedAt !== null) {
    if (seekedAt !== null && seekedAt >= next.seekAskedAt) {
      if (now - seekedAt < SYNC_AFTER_SEEK_MS) {
        return { state: next, rate: 1, seekToMs: null };
      }
      const useless = Math.abs(error) > SYNC_SEEK_MS ? next.useless + 1 : 0;
      const tired = useless >= SYNC_USELESS_LIMIT;
      next = {
        ...next,
        lead: clamp(next.lead + clamp(error / 2, -SYNC_LEAD_STEP_MS, SYNC_LEAD_STEP_MS), 0, SYNC_LEAD_MAX_MS),
        seekAskedAt: null,
        bigReadings: 0,
        correcting: false,
        useless: tired ? 0 : useless,
        cooldownUntil: seekedAt + (tired ? SYNC_USELESS_COOLDOWN_MS : SYNC_COOLDOWN_MS),
      };
    } else if (now - next.seekAskedAt > SYNC_SEEK_TIMEOUT_MS) {
      next = { ...next, seekAskedAt: null };
    } else {
      return { state: next, rate: 1, seekToMs: null };
    }
  }

  const size = Math.abs(error);
  const calmReadings = size <= SYNC_SETTLED_MS ? next.calmReadings + 1 : 0;
  const settled = next.settled || calmReadings >= SYNC_SETTLED_READINGS;
  const limit = settled ? SYNC_SEEK_MS : SYNC_START_SEEK_MS;
  const bigReadings = size > limit ? next.bigReadings + 1 : 0;
  const mayEnd = loop || (targetMs < durationMs - SYNC_END_GUARD_MS && currentMs < durationMs - SYNC_END_GUARD_MS);
  if (bigReadings >= SYNC_SEEK_READINGS && now >= next.cooldownUntil && mayEnd) {
    const aimed = targetMs + next.lead;
    const seekToMs = loop ? ((aimed % durationMs) + durationMs) % durationMs : Math.min(aimed, durationMs);
    return {
      state: { ...next, settled: false, calmReadings: 0, bigReadings: 0, correcting: false, seekAskedAt: now },
      rate: 1,
      seekToMs,
    };
  }

  const correcting = next.correcting ? size >= SYNC_STOP_MS : size > SYNC_START_MS;
  const most = settled ? SYNC_MAX_RATE_DELTA : SYNC_START_RATE_DELTA;
  const gain = settled ? 1 : SYNC_START_GAIN;
  const rate = correcting ? Math.round((1 + clamp((gain * error) / 1000, -most, most)) * 100) / 100 : 1;
  return { state: { ...next, settled, calmReadings, bigReadings, correcting }, rate, seekToMs: null };
};
