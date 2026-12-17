import { describe, expect, it } from 'vitest';

import {
  createFrameClock,
  creatorRateAvailable,
  effectiveCreatorFrameRate,
  refreshHzFromDeltas,
  takeFrameSlot,
} from './frame-clock';

const intervalOf = (rate: number): number => 1000 / rate;

describe('frame clock', () => {
  it('stays on the grid for a minute of on-time ticks', () => {
    const clock = createFrameClock(60);
    const interval = intervalOf(60);
    expect(takeFrameSlot(clock, 0)).toBe(true);
    for (let index = 1; index <= 3600; index += 1) {
      expect(takeFrameSlot(clock, index * interval)).toBe(true);
    }
    expect(clock.origin).toBe(0);
    expect(clock.nextIndex).toBe(3601);
  });

  it('accepts a frame a quarter of a slot early and refuses one earlier than that', () => {
    const clock = createFrameClock(60);
    const interval = intervalOf(60);
    expect(takeFrameSlot(clock, 0)).toBe(true);
    expect(takeFrameSlot(clock, interval * 0.5)).toBe(false);
    expect(clock.nextIndex).toBe(1);
    expect(takeFrameSlot(clock, interval * 0.8)).toBe(true);
    expect(clock.nextIndex).toBe(2);
  });

  it('skips a late tick onto the current slot instead of catching up', () => {
    const clock = createFrameClock(60);
    const interval = intervalOf(60);
    expect(takeFrameSlot(clock, 0)).toBe(true);
    const now = 100;
    expect(takeFrameSlot(clock, now)).toBe(true);
    const indexNow = Math.floor((now + interval * 0.25) / interval);
    expect(clock.nextIndex).toBe(indexNow + 1);
    expect(clock.nextIndex).toBeGreaterThan(2);
    expect(takeFrameSlot(clock, now)).toBe(false);
  });

  it('paints the creator and the program on different counts when their rates differ', () => {
    const creator = createFrameClock(60);
    const program = createFrameClock(30);
    let paints = 0;
    let publishes = 0;
    const step = intervalOf(144);
    const seconds = 2;
    for (let time = 0; time < seconds * 1000; time += step) {
      if (takeFrameSlot(creator, time)) {
        paints += 1;
      }
      if (takeFrameSlot(program, time)) {
        publishes += 1;
      }
    }
    expect(paints).toBeGreaterThan(publishes + 40);
    expect(paints).toBeGreaterThanOrEqual(seconds * 60 - 2);
    expect(paints).toBeLessThanOrEqual(seconds * 60 + 2);
    expect(publishes).toBeGreaterThanOrEqual(seconds * 30 - 2);
    expect(publishes).toBeLessThanOrEqual(seconds * 30 + 2);
  });

  it('reads a refresh rate from a steady sample and withholds a thin one', () => {
    expect(refreshHzFromDeltas(Array.from({ length: 12 }, () => 1000 / 144))).toBeCloseTo(144, 0);
    expect(refreshHzFromDeltas([16, 16, 16])).toBeNull();
    expect(refreshHzFromDeltas([])).toBeNull();
  });

  it('offers 120 and 144 only when the display keeps up, and drops them while hidden', () => {
    expect(creatorRateAvailable(60, null)).toBe(true);
    expect(creatorRateAvailable(120, null)).toBe(false);
    expect(creatorRateAvailable(120, 119)).toBe(true);
    expect(creatorRateAvailable(144, 120)).toBe(false);
    expect(effectiveCreatorFrameRate(144, 60, false)).toBe(60);
    expect(effectiveCreatorFrameRate(144, 144, false)).toBe(144);
    expect(effectiveCreatorFrameRate(144, 144, true)).toBe(60);
  });
});
