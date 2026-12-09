/** Creator canvas cap. 120 and 144 are offered only when the display refreshes at least that fast. */
export const CREATOR_FRAME_RATES = [60, 120, 144] as const;

export type CreatorFrameRate = (typeof CREATOR_FRAME_RATES)[number];

/** Choices in the Program Output control. The document may still store another positive rate. */
export const PROGRAM_FRAME_RATES = [30, 60] as const;

export type ProgramFrameRate = (typeof PROGRAM_FRAME_RATES)[number];

const EARLY_FRACTION = 0.25;

/**
 * One paced clock. Slot `n` opens at `origin + n * period`, so a late tick skips ahead
 * instead of queuing the missed frames, and the phase does not drift.
 */
export type FrameClock = {
  rate: number;
  /** `performance.now()` of slot 0. `NaN` until the first slot is taken. */
  origin: number;
  /** Index of the next slot that may be taken. */
  nextIndex: number;
};

export const isCreatorFrameRate = (value: unknown): value is CreatorFrameRate =>
  value === 60 || value === 120 || value === 144;

export const isProgramFrameRate = (value: unknown): value is ProgramFrameRate => value === 30 || value === 60;

export const createFrameClock = (rate: number): FrameClock => ({
  rate,
  origin: Number.NaN,
  nextIndex: 0,
});

/** Forgets the phase so the next take paints immediately. The rate stays. */
export const resetFrameClock = (clock: FrameClock): void => {
  clock.origin = Number.NaN;
  clock.nextIndex = 0;
};

/** Changes the rate and forgets the phase. A matching rate leaves the phase alone. */
export const retargetFrameClock = (clock: FrameClock, rate: number): void => {
  if (!(rate > 0) || clock.rate === rate) {
    return;
  }
  clock.rate = rate;
  resetFrameClock(clock);
};

/**
 * True when `now` may occupy the current slot. A frame up to a quarter of a period early
 * still takes it. A late frame skips to the slot `now` falls in.
 */
export const takeFrameSlot = (clock: FrameClock, now: number): boolean => {
  const interval = 1000 / clock.rate;
  if (!(interval > 0) || !Number.isFinite(now)) {
    return false;
  }
  if (!Number.isFinite(clock.origin)) {
    clock.origin = now;
    clock.nextIndex = 1;
    return true;
  }
  const early = interval * EARLY_FRACTION;
  const dueAt = clock.origin + clock.nextIndex * interval;
  if (now < dueAt - early) {
    return false;
  }
  const indexNow = Math.floor((now - clock.origin + early) / interval);
  clock.nextIndex = Math.max(clock.nextIndex, indexNow) + 1;
  return true;
};

/** Median gap of a short `requestAnimationFrame` sample, as Hz. Null when the sample is too thin. */
export const refreshHzFromDeltas = (deltasMs: readonly number[]): number | null => {
  const samples = deltasMs.filter((delta) => delta > 2 && delta < 80).sort((left, right) => left - right);
  if (samples.length < 8) {
    return null;
  }
  const mid = samples[Math.floor(samples.length / 2)];
  if (mid === undefined || !(mid > 0)) {
    return null;
  }
  const hz = 1000 / mid;
  return Number.isFinite(hz) ? hz : null;
};

/** 60 is always available. 120 and 144 need a measurement at least that high, with 2 Hz of slack. */
export const creatorRateAvailable = (rate: CreatorFrameRate, refreshHz: number | null): boolean => {
  if (rate === 60) {
    return true;
  }
  if (refreshHz === null) {
    return false;
  }
  return refreshHz >= rate - 2;
};

/** Stored choice, clamped to what this display can show. A hidden tab never keeps 120 or 144. */
export const effectiveCreatorFrameRate = (
  stored: CreatorFrameRate,
  refreshHz: number | null,
  hidden: boolean,
): CreatorFrameRate => {
  const rate = creatorRateAvailable(stored, refreshHz) ? stored : 60;
  if (hidden && rate > 60) {
    return 60;
  }
  return rate;
};
