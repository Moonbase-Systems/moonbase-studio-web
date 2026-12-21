import { describe, expect, it } from 'vitest';

import type { RecordingStats, RuntimeStats } from '../models/bridge/contract.generated';
import { runtimeStatsRecording } from '../models/bridge/examples.generated';
import { recordingReadout } from './recording-readout';

const GIB = 1024 ** 3;

const numbers: RecordingStats = {
  bytes: 48_234_496,
  fps: 30,
  speed: 1,
  skippedFrames: 0,
  filledMs: 0,
  droppedMs: 0,
  freeBytes: 200 * GIB,
};

const sample = (recording: RecordingStats | null | undefined): RuntimeStats => {
  const { recording: _dropped, ...rest } = runtimeStatsRecording.payload;
  return (recording === undefined ? rest : { ...rest, recording }) as RuntimeStats;
};

const row = (rows: ReturnType<typeof recordingReadout>, key: string) => rows.find((entry) => entry.key === key);

describe('recording readout', () => {
  it('lists the seven rows while a recording runs', () => {
    for (const state of ['starting', 'recording', 'stopping'] as const) {
      const rows = recordingReadout({ sample: sample(numbers), recording: { state } });
      expect(rows.map((entry) => entry.key)).toEqual(['size', 'free', 'fps', 'speed', 'skipped', 'filled', 'dropped']);
    }
  });

  it('reads the example of the contract', () => {
    const rows = recordingReadout({ sample: runtimeStatsRecording.payload, recording: { state: 'recording' } });
    expect(row(rows, 'size')?.value).toBe(48_234_496);
    expect(row(rows, 'free')?.value).toBe(214_748_364_800);
  });

  it('shows nothing after the recording ended, even for a late sample', () => {
    for (const state of ['idle', 'error'] as const) {
      expect(recordingReadout({ sample: sample(numbers), recording: { state } })).toEqual([]);
    }
    expect(recordingReadout({ sample: sample(numbers), recording: null })).toEqual([]);
  });

  it('shows no rows for an older Bridge that sends no recording field', () => {
    expect(recordingReadout({ sample: sample(undefined), recording: { state: 'recording' } })).toEqual([]);
  });

  it('shows empty values for null, and no rows before the first sample', () => {
    const rows = recordingReadout({ sample: sample(null), recording: { state: 'starting' } });
    expect(rows).toHaveLength(7);
    expect(rows.every((entry) => entry.value === null && entry.level === 'none')).toBe(true);
    const waiting = recordingReadout({ sample: null, recording: { state: 'starting' } });
    expect(waiting).toHaveLength(7);
    expect(waiting.every((entry) => entry.value === null)).toBe(true);
  });

  it('judges free space, speed, skipped frames and sound the recorder had to fix', () => {
    const level = (change: Partial<RecordingStats>, key: string) =>
      row(recordingReadout({ sample: sample({ ...numbers, ...change }), recording: { state: 'recording' } }), key)
        ?.level;
    expect(level({}, 'free')).toBe('ok');
    expect(level({ freeBytes: 5 * GIB - 1 }, 'free')).toBe('warn');
    expect(level({ freeBytes: GIB - 1 }, 'free')).toBe('bad');
    expect(level({}, 'speed')).toBe('ok');
    expect(level({ speed: 0.97 }, 'speed')).toBe('warn');
    expect(level({ speed: 0.8 }, 'speed')).toBe('bad');
    expect(level({}, 'skipped')).toBe('ok');
    expect(level({ skippedFrames: 3 }, 'skipped')).toBe('bad');
    expect(level({ filledMs: 20 }, 'filled')).toBe('warn');
    expect(level({ droppedMs: 20 }, 'dropped')).toBe('warn');
    expect(level({ bytes: 1 }, 'size')).toBe('none');
    expect(level({ fps: 12 }, 'fps')).toBe('none');
  });
});
