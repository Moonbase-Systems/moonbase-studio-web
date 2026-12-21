import { describe, expect, it } from 'vitest';

import type { RuntimeStats } from '../models/bridge/contract.generated';
import { runtimeMonitor } from './runtime-monitor';

const sample = (second: number, overrides: Partial<RuntimeStats> = {}): RuntimeStats => ({
  at: new Date(Date.UTC(2026, 11, 4, 12, 0, second)).toISOString(),
  fps: 30,
  bitrateKbps: 4500,
  speed: 1,
  droppedFrames: 0,
  cpuPercent: 20,
  memoryBytes: 200_000_000,
  ...overrides,
});

const at = (second: number) => Date.UTC(2026, 11, 4, 12, 0, second);
const row = (monitor: ReturnType<typeof runtimeMonitor>, id: string) => monitor.rows.find((r) => r.id === id);

describe('runtime monitor', () => {
  it('reads the last sample', () => {
    const monitor = runtimeMonitor({ stats: [sample(0), sample(1)], targetFps: 30, running: true, now: at(2) });
    expect(row(monitor, 'fps')).toEqual({ id: 'fps', value: 30, level: 'ok' });
    expect(row(monitor, 'bitrate')?.value).toBe(4500);
    expect(monitor.stale).toBe(false);
    expect(monitor.bitrateHistory).toEqual([4500, 4500]);
  });

  it('shows null as no reading, not zero', () => {
    const monitor = runtimeMonitor({
      stats: [sample(0, { fps: null, bitrateKbps: null, speed: null, droppedFrames: null })],
      targetFps: 30,
      running: true,
      now: at(1),
    });
    for (const id of ['fps', 'bitrate', 'speed', 'dropped']) {
      expect(row(monitor, id)).toMatchObject({ value: null, level: 'none' });
    }
    expect(row(monitor, 'cpu')?.level).toBe('ok');
  });

  it('grades fps against the output frame rate', () => {
    const grade = (fps: number) =>
      row(runtimeMonitor({ stats: [sample(0, { fps })], targetFps: 29.97, running: true, now: at(0) }), 'fps')?.level;
    expect(grade(29.9)).toBe('ok');
    expect(grade(27)).toBe('warn');
    expect(grade(20)).toBe('bad');
  });

  it('warns about frames dropped in the last ten seconds only', () => {
    const recent = runtimeMonitor({
      stats: [sample(0, { droppedFrames: 3 }), sample(1, { droppedFrames: 5 })],
      targetFps: 30,
      running: true,
      now: at(1),
    });
    expect(row(recent, 'dropped')).toEqual({ id: 'dropped', value: 5, level: 'warn' });

    const old = runtimeMonitor({
      stats: Array.from({ length: 12 }, (_, i) => sample(i, { droppedFrames: i === 0 ? 1 : 5 })),
      targetFps: 30,
      running: true,
      now: at(12),
    });
    expect(row(old, 'dropped')?.level).toBe('ok');
  });

  it('is stale when samples stop while running', () => {
    expect(runtimeMonitor({ stats: [sample(0)], targetFps: 30, running: true, now: at(5) }).stale).toBe(true);
    expect(runtimeMonitor({ stats: [], targetFps: 30, running: true, now: at(0) }).stale).toBe(true);
    expect(runtimeMonitor({ stats: [], targetFps: 30, running: false, now: at(0) }).stale).toBe(false);
  });
});
