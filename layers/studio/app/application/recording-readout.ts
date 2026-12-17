import type { RecordingState, RuntimeStats } from '../models/bridge/contract.generated';
import { isRecordingBusy } from './bridge-connection';

const GIB = 1024 ** 3;
/** Below this the disk is low (`lowDisk` in `recording.state`). */
const FREE_WARN_BYTES = 5 * GIB;
/** Bridge ends the recording cleanly below this. */
const FREE_BAD_BYTES = 1 * GIB;
/** The recorder's `ffmpeg` runs at real time or better. */
const SPEED_OK = 0.99;
const SPEED_BAD = 0.9;

export type RecordingReadoutKey = 'size' | 'free' | 'fps' | 'speed' | 'skipped' | 'filled' | 'dropped';

/** `none`: nothing to judge, or no number. */
export type RecordingReadoutLevel = 'none' | 'ok' | 'warn' | 'bad';

export type RecordingReadoutRow = {
  key: RecordingReadoutKey;
  /** The measurement as Bridge sent it, `null` when it has none. */
  value: number | null;
  level: RecordingReadoutLevel;
};

const judge = (value: number | null, level: (value: number) => RecordingReadoutLevel): RecordingReadoutLevel =>
  value === null ? 'none' : level(value);

/**
 * The numbers of the recording to a file (`runtime.stats.recording`, contract 1.13), one row each.
 *
 * No rows unless a recording is `starting`, `recording` or `stopping`: Bridge may send one last
 * sample after the recording ended. No rows either from a Bridge older than 1.13, whose samples
 * have no `recording` field. A `null` there (the file is not open yet) gives rows without values.
 */
export const recordingReadout = (input: {
  sample: RuntimeStats | null;
  recording: { state: RecordingState } | null;
}): RecordingReadoutRow[] => {
  if (!isRecordingBusy(input.recording)) {
    return [];
  }
  // A sample without the field comes from a Bridge older than 1.13.
  if (input.sample !== null && input.sample.recording === undefined) {
    return [];
  }
  const numbers = input.sample?.recording ?? null;
  const at = (key: keyof NonNullable<RuntimeStats['recording']>): number | null => numbers?.[key] ?? null;
  const bytes = at('bytes');
  const free = at('freeBytes');
  const speed = at('speed');
  const skipped = at('skippedFrames');
  const filled = at('filledMs');
  const dropped = at('droppedMs');
  return [
    { key: 'size', value: bytes, level: 'none' },
    {
      key: 'free',
      value: free,
      level: judge(free, (value) => (value < FREE_BAD_BYTES ? 'bad' : value < FREE_WARN_BYTES ? 'warn' : 'ok')),
    },
    { key: 'fps', value: at('fps'), level: 'none' },
    {
      key: 'speed',
      value: speed,
      level: judge(speed, (value) => (value < SPEED_BAD ? 'bad' : value < SPEED_OK ? 'warn' : 'ok')),
    },
    { key: 'skipped', value: skipped, level: judge(skipped, (value) => (value > 0 ? 'bad' : 'ok')) },
    { key: 'filled', value: filled, level: judge(filled, (value) => (value > 0 ? 'warn' : 'ok')) },
    { key: 'dropped', value: dropped, level: judge(dropped, (value) => (value > 0 ? 'warn' : 'ok')) },
  ];
};
