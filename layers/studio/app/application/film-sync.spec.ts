import { describe, expect, it } from 'vitest';

import {
  type FilmClockState,
  filmError,
  filmPositionAt,
  type FilmSyncInput,
  type FilmSyncState,
  idleFilmSync,
  stepFilmClock,
  stepFilmSync,
} from './film-sync';

/** A small deterministic random source, so a failing run can be repeated. */
const random = (seed: number) => {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
};

describe('film clock', () => {
  it('finds the offset of the least delayed reading, not the mean, under jitter', () => {
    const next = random(7);
    let clock: FilmClockState | null = null;
    // The sound is at `now + 1000` for every reading, but each one arrives 0 to 60 ms late.
    for (let sentAt = 0; sentAt <= 6000; sentAt += 66.7) {
      const arrival = sentAt + next() * 60;
      clock = stepFilmClock(clock, sentAt + 1000 + 0, arrival);
    }
    // The truth is "position = sentAt + 1000", i.e. offset 1000 against the send time.
    expect(clock).not.toBeNull();
    expect(clock!.offsetMs).toBeGreaterThan(1000 - 6);
    expect(clock!.offsetMs).toBeLessThanOrEqual(1000);
  });

  it('does not lag behind when the delay changes: the top of the window expires', () => {
    let clock: FilmClockState | null = null;
    for (let t = 0; t <= 3000; t += 66.7) {
      clock = stepFilmClock(clock, t + 1000, t);
    }
    // From now on every reading is 40 ms late, steadily (not jitter).
    for (let t = 3000; t <= 6000; t += 66.7) {
      clock = stepFilmClock(clock, t + 1000 - 40, t);
    }
    expect(clock!.offsetMs).toBeCloseTo(960, 5);
  });

  it('moves down fast when three close readings are far below the estimate', () => {
    let clock: FilmClockState | null = null;
    for (let t = 0; t <= 1000; t += 66.7) {
      clock = stepFilmClock(clock, t + 1000, t);
    }
    // The latency grew by 60 ms: three readings, equally early, then the estimate follows.
    let t = 1066.7;
    for (let i = 0; i < 3; i += 1) {
      clock = stepFilmClock(clock, t + 940, t);
      t += 66.7;
    }
    expect(clock!.offsetMs).toBeCloseTo(940, 5);
  });

  it('starts again when the position steps back, and after a gap', () => {
    let clock: FilmClockState | null = stepFilmClock(null, 1900, 1000);
    clock = stepFilmClock(clock, 1960, 1060);
    clock = stepFilmClock(clock, 30, 1130);
    expect(clock.samples).toHaveLength(1);
    expect(filmPositionAt(clock, 1230)).toBeCloseTo(130, 5);
    clock = stepFilmClock(clock, 5000, 2000);
    expect(clock.samples).toHaveLength(1);
    expect(clock.offsetMs).toBe(3000);
  });
});

const input = (over: Partial<FilmSyncInput> = {}): FilmSyncInput => ({
  targetMs: 5000,
  currentMs: 5000,
  durationMs: 10_000,
  loop: false,
  now: 10_000,
  seekedAt: null,
  ...over,
});

describe('film error', () => {
  it('takes the short way around a loop and the plain difference otherwise', () => {
    expect(filmError(30, 1990, 2000, true)).toBeCloseTo(40, 5);
    expect(filmError(1990, 30, 2000, true)).toBeCloseTo(-40, 5);
    expect(filmError(30, 1990, 2000, false)).toBe(-1960);
    // A target that ran past the end of Bridge's slightly longer period.
    expect(filmError(2010, 1990, 2000, true)).toBeCloseTo(20, 5);
  });
});

/** A film that has been in step since it started: corrections are gentle from here on. */
const settledSync = (lead?: number): FilmSyncState => ({ ...idleFilmSync(lead), settled: true });

describe('film sync step', () => {
  it('catches up fast until five readings in a row were in step, then gently', () => {
    let result = stepFilmSync(idleFilmSync(), input({ targetMs: 5100 }));
    expect(result.rate).toBe(1.3);
    expect(stepFilmSync(idleFilmSync(), input({ targetMs: 5400 })).rate).toBe(1.5);
    expect(stepFilmSync(idleFilmSync(), input({ targetMs: 4600 })).rate).toBe(0.5);
    for (let i = 0; i < 4; i += 1) {
      result = stepFilmSync(result.state, input({ targetMs: 5010 }));
    }
    expect(result.state.settled).toBe(false);
    // One reading out of step starts the count again.
    result = stepFilmSync(result.state, input({ targetMs: 5100 }));
    for (let i = 0; i < 5; i += 1) {
      result = stepFilmSync(result.state, input({ targetMs: 5010 }));
    }
    expect(result.state.settled).toBe(true);
    expect(stepFilmSync(result.state, input({ targetMs: 5150 })).rate).toBe(1.1);
  });

  it('seeks at the start only for what the fast rate cannot do in a second', () => {
    const twice = (targetMs: number) => {
      const first = stepFilmSync(idleFilmSync(), input({ targetMs, now: 1000 }));
      return stepFilmSync(first.state, input({ targetMs, now: 1066 })).seekToMs;
    };
    expect(twice(5450)).toBeNull();
    expect(twice(5550)).not.toBeNull();
  });

  it('waits after seeked until the film moves, before it judges the seek', () => {
    const sought = { ...settledSync(), seekAskedAt: 1000 };
    const early = stepFilmSync(sought, input({ targetMs: 5000, currentMs: 4400, now: 1300, seekedAt: 1290 }));
    expect(early.state.lead).toBe(sought.lead);
    expect(early.state.seekAskedAt).toBe(1000);
    expect(early.rate).toBe(1);
    const later = stepFilmSync(early.state, input({ targetMs: 5000, currentMs: 4900, now: 1700, seekedAt: 1290 }));
    expect(later.state.seekAskedAt).toBeNull();
    expect(later.state.lead).toBe(sought.lead + 50);
  });

  it('leaves the rate alone inside the dead band and has hysteresis', () => {
    let result = stepFilmSync(settledSync(), input({ targetMs: 5015 }));
    expect(result.rate).toBe(1);
    result = stepFilmSync(result.state, input({ targetMs: 5030 }));
    expect(result.rate).toBe(1.03);
    // 12 ms is below the start threshold, but the correction goes on until 8 ms.
    result = stepFilmSync(result.state, input({ targetMs: 5012 }));
    expect(result.rate).toBe(1.01);
    result = stepFilmSync(result.state, input({ targetMs: 5007 }));
    expect(result.rate).toBe(1);
  });

  it('limits the rate to 10 percent either way', () => {
    expect(stepFilmSync(settledSync(), input({ targetMs: 5150 })).rate).toBe(1.1);
    expect(stepFilmSync(settledSync(), input({ targetMs: 4850 })).rate).toBe(0.9);
  });

  it('seeks only on the second reading in a row above 200 ms, with the lead', () => {
    const first = stepFilmSync(settledSync(), input({ targetMs: 8000, now: 1000 }));
    expect(first.seekToMs).toBeNull();
    const second = stepFilmSync(first.state, input({ targetMs: 8066, now: 1066 }));
    expect(second.seekToMs).toBe(8066 + 120);
    expect(second.rate).toBe(1);
    const lone = stepFilmSync(first.state, input({ targetMs: 5000, now: 1066 }));
    expect(lone.seekToMs).toBeNull();
  });

  it('seeks inside the loop, and not near the end of a once film', () => {
    const big = (over: Partial<FilmSyncInput>) => {
      const first = stepFilmSync(settledSync(), input({ ...over, now: 1000 }));
      return stepFilmSync(first.state, input({ ...over, now: 1066 })).seekToMs;
    };
    expect(big({ loop: true, durationMs: 2000, targetMs: 1950, currentMs: 800 })).toBeCloseTo(70, 5);
    expect(big({ targetMs: 9800, currentMs: 5000 })).toBeNull();
    expect(big({ targetMs: 5000, currentMs: 9800 })).toBeNull();
  });

  it('learns half of the error that is left after a seek, and rests for the cooldown', () => {
    let result = stepFilmSync(settledSync(), input({ targetMs: 8000, now: 1000 }));
    result = stepFilmSync(result.state, input({ targetMs: 8066, now: 1066 }));
    expect(result.seekToMs).not.toBeNull();
    // While the seek runs, nothing else happens.
    const waiting = stepFilmSync(result.state, input({ targetMs: 8200, now: 1200, seekedAt: null }));
    expect(waiting.seekToMs).toBeNull();
    expect(waiting.rate).toBe(1);
    // The seek landed 90 ms behind the target: the lead grows by 45.
    const landed = stepFilmSync(waiting.state, input({ targetMs: 8500, currentMs: 8410, now: 1800, seekedAt: 1390 }));
    expect(landed.state.lead).toBe(165);
    expect(landed.state.cooldownUntil).toBe(1390 + 1500);
    // After a seek the film is not in step yet: it catches up fast.
    expect(landed.rate).toBe(1.27);
    // A big error inside the cooldown is not sought.
    let again = stepFilmSync(landed.state, input({ targetMs: 9000, currentMs: 8410, now: 1900 }));
    again = stepFilmSync(again.state, input({ targetMs: 9066, currentMs: 8410, now: 1966 }));
    expect(again.seekToMs).toBeNull();
    // After it, it is.
    again = stepFilmSync(again.state, input({ targetMs: 9100, currentMs: 8410, now: 3000 }));
    expect(again.seekToMs).not.toBeNull();
  });

  it('keeps the lead between 0 and 600 ms', () => {
    const ahead = { ...idleFilmSync(100), seekAskedAt: 1000 };
    const down = stepFilmSync(ahead, input({ targetMs: 5000, currentMs: 6000, now: 1700, seekedAt: 1290 }));
    expect(down.state.lead).toBe(0);
    const up = stepFilmSync(
      { ...idleFilmSync(500), seekAskedAt: 1000 },
      input({ targetMs: 9000, now: 1700, seekedAt: 1290 }),
    );
    expect(up.state.lead).toBe(600);
  });

  it('rests for 10 seconds after three seeks that did not help', () => {
    let state = idleFilmSync();
    let now = 1000;
    for (let i = 0; i < 3; i += 1) {
      state = { ...state, seekAskedAt: now };
      const landed = stepFilmSync(
        state,
        input({ targetMs: 9000, currentMs: 5000, now: now + 700, seekedAt: now + 290 }),
      );
      state = landed.state;
      now += 2000;
    }
    expect(state.cooldownUntil).toBe(1000 + 4000 + 290 + 10_000);
  });
});
