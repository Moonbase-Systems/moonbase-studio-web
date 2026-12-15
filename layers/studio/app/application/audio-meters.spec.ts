import { describe, expect, it } from 'vitest';

import { type MeterState, stepMeter } from './audio-meters';

const FRAME = 1000 / 60;
const reading = (rmsDb: number, peakDb = rmsDb) => ({ rmsDb, peakDb });

describe('stepMeter', () => {
  it('rises from the floor with the weight of one 60 Hz frame', () => {
    expect(stepMeter(undefined, reading(-20), 1000).rmsDb).toBeCloseTo(-34, 2);
  });

  it('falls slowly, and the same in one long step as in four short ones', () => {
    const start: MeterState = { rmsDb: -20, peakDb: -20, peakAt: 0, at: 0 };
    expect(stepMeter(start, reading(-60), FRAME).rmsDb).toBeCloseTo(-27.2, 2);
    expect(stepMeter(start, reading(-60), 4 * FRAME).rmsDb).toBeCloseTo(-41.92, 2);
  });

  it('gives one 66.667 ms step the numbers of four 16.667 ms steps, rising and falling', () => {
    for (const [from, target] of [
      [-20, -60],
      [-50, -10],
    ] as const) {
      const start: MeterState = { rmsDb: from, peakDb: from, peakAt: 0, at: 0 };
      const long = stepMeter(start, reading(target), 4 * FRAME);
      let short = start;
      for (let step = 1; step <= 4; step += 1) {
        short = stepMeter(short, reading(target), step * FRAME);
      }
      expect(long.rmsDb).toBeCloseTo(short.rmsDb, 2);
    }
  });

  it('leaves the RMS alone when no time has passed', () => {
    const start: MeterState = { rmsDb: -20, peakDb: -20, peakAt: 0, at: 500 };
    expect(stepMeter(start, reading(-60), 500).rmsDb).toBeCloseTo(-20, 2);
    expect(stepMeter(start, reading(-5), 500).rmsDb).toBeCloseTo(-20, 2);
  });

  it('holds a peak for 800 ms and lets a higher one replace it at once', () => {
    const first = stepMeter(undefined, reading(-30, -6), 1000);
    expect(first.peakDb).toBe(-6);
    expect(stepMeter(first, reading(-30), 1800).peakDb).toBe(-6);
    expect(stepMeter(first, reading(-30), 1801).peakDb).toBe(-30);
    expect(stepMeter(first, reading(-30, -2), 1100).peakDb).toBe(-2);
  });

  it('snaps to the reading when closer than 0.05 dB', () => {
    const start: MeterState = { rmsDb: -59.97, peakDb: -60, peakAt: 0, at: 0 };
    expect(stepMeter(start, reading(-60), FRAME).rmsDb).toBe(-60);
  });
});
