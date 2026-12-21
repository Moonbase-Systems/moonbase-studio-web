import { describe, expect, it } from 'vitest';

import type { RuntimeStats } from '../models/bridge/contract.generated';
import { broadcastStripView } from './broadcast-strip-view';

const NOW = Date.parse('2026-12-21T12:00:00.000Z');

const sample = (partial: Partial<RuntimeStats> = {}, agoMs = 500): RuntimeStats => ({
  at: new Date(NOW - agoMs).toISOString(),
  bitrateKbps: null,
  cpuPercent: null,
  droppedFrames: null,
  fps: null,
  memoryBytes: null,
  speed: null,
  ...partial,
});

/** `count` samples a second apart, the last one 500 ms old, with a counter rising from `from` to `to`. */
const series = (
  count: number,
  counters: { dropped?: [number, number]; skipped?: [number, number] },
  rest: Partial<RuntimeStats> = {},
): RuntimeStats[] =>
  Array.from({ length: count }, (_, index) => {
    const ratio = count === 1 ? 1 : index / (count - 1);
    const at = (range: [number, number]) => Math.round(range[0] + (range[1] - range[0]) * ratio);
    return sample(
      {
        fps: 60,
        droppedFrames: counters.dropped ? at(counters.dropped) : null,
        encoderSkippedFrames: counters.skipped ? at(counters.skipped) : null,
        ...rest,
      },
      500 + (count - 1 - index) * 1000,
    );
  });

const base = { connected: true, rtmp: 'live' as const, simulated: false, now: NOW };

describe('broadcastStripView', () => {
  it('is offline without Bridge whatever else is given', () => {
    expect(broadcastStripView({ ...base, connected: false, stats: [sample({ fps: 60 })] })).toEqual({
      fps: null,
      bitrateMbps: null,
      lostPercent: null,
      link: 'offline',
    });
  });

  it('has no numbers and no stream without samples', () => {
    for (const rtmp of [null, 'idle'] as const) {
      expect(broadcastStripView({ ...base, rtmp, stats: [] })).toEqual({
        fps: null,
        bitrateMbps: null,
        lostPercent: null,
        link: 'idle',
      });
    }
  });

  it('reads the last fresh sample', () => {
    const view = broadcastStripView({
      ...base,
      stats: [sample({ fps: 59.9, bitrateKbps: 6012.5, droppedFrames: 0 })],
    });
    expect(view.fps).toBe(59.9);
    expect(view.bitrateMbps).toBeCloseTo(6.0125, 6);
    expect(view.lostPercent).toBe(0);
    expect(view.link).toBe('stable');
  });

  it('counts the loss over ten samples', () => {
    const lossy = broadcastStripView({ ...base, stats: series(10, { dropped: [0, 6] }) });
    expect(lossy.lostPercent).toBeCloseTo(1.0989, 3);
    expect(lossy.link).toBe('unstable');
    const small = broadcastStripView({ ...base, stats: series(10, { dropped: [0, 3] }) });
    expect(small.lostPercent).toBeCloseTo(0.5525, 3);
    expect(small.link).toBe('stable');
  });

  it('adds the frames the encoder skipped', () => {
    const view = broadcastStripView({ ...base, stats: series(10, { dropped: [0, 3], skipped: [0, 3] }) });
    expect(view.lostPercent).toBeCloseTo(1.0989, 3);
  });

  it('counts a restarted ffmpeg as no loss', () => {
    expect(broadcastStripView({ ...base, stats: series(10, { dropped: [100, 0] }) }).lostPercent).toBe(0);
  });

  it('has no percentage when no counter is reported', () => {
    expect(broadcastStripView({ ...base, stats: series(10, {}) }).lostPercent).toBeNull();
  });

  it('is unstable when the last sample is old', () => {
    expect(broadcastStripView({ ...base, stats: [sample({ fps: 60, droppedFrames: 0 }, 4000)] }).link).toBe('unstable');
    expect(broadcastStripView({ ...base, stats: [sample({ fps: 60, droppedFrames: 0 }, 2000)] }).link).toBe('stable');
  });

  it('is unstable when ffmpeg is slower than real time', () => {
    expect(broadcastStripView({ ...base, stats: [sample({ fps: 60, speed: 0.95 })] }).link).toBe('unstable');
    expect(broadcastStripView({ ...base, stats: [sample({ fps: 60, speed: 0.98 })] }).link).toBe('stable');
  });

  it('names the states of the connection', () => {
    expect(broadcastStripView({ ...base, rtmp: 'connecting', stats: [] }).link).toBe('connecting');
    expect(broadcastStripView({ ...base, rtmp: 'paused', stats: [] }).link).toBe('paused');
    expect(broadcastStripView({ ...base, rtmp: 'error', stats: [] }).link).toBe('lost');
  });

  it('says simulated for a simulated output, even with a big loss', () => {
    expect(broadcastStripView({ ...base, simulated: true, stats: series(10, { dropped: [0, 60] }) }).link).toBe(
      'simulated',
    );
  });

  it('has no numbers when only a recording runs', () => {
    expect(broadcastStripView({ ...base, rtmp: 'idle', stats: [sample()] })).toEqual({
      fps: null,
      bitrateMbps: null,
      lostPercent: null,
      link: 'idle',
    });
  });
});
