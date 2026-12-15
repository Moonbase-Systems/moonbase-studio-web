import { LEVEL_FLOOR_DB } from '../models/audio.domain';

export type AudioLevelReading = {
  rmsDb: number;
  peakDb: number;
};

export type AudioLevels = {
  channels: Record<string, AudioLevelReading>;
  master: AudioLevelReading;
  overlay: AudioLevelReading;
  reductions: Record<string, number>;
  chainError: string | null;
  /** Who measured the channels and the master. */
  origin: 'browser' | 'bridge';
  /** Bridge mixes, but sent no reading for `LEVELS_STALE_MS`. */
  stale: boolean;
};

export const PEAK_HOLD_MS = 800;
export const LEVELS_STALE_MS = 500;

/** One frame of the browser's animation loop. The ballistics are defined per frame at 60 Hz. */
const FRAME_MS = 1000 / 60;
const RISE_KEEP = 0.35;
const FALL_KEEP = 0.82;
/** A reading this close to the target is the target, so a meter comes to rest exactly. */
const SNAP_DB = 0.05;
const MAX_STEP_MS = 1000;

export type MeterState = AudioLevelReading & { peakAt: number; at: number };

const floorReading = (): AudioLevelReading => ({ rmsDb: LEVEL_FLOOR_DB, peakDb: LEVEL_FLOOR_DB });

export const emptyAudioLevels = (): AudioLevels => ({
  channels: {},
  master: floorReading(),
  overlay: floorReading(),
  reductions: {},
  chainError: null,
  origin: 'browser',
  stale: false,
});

/**
 * Moves a meter towards `reading`: fast up, slow down, and a peak held for `PEAK_HOLD_MS`.
 * The smoothing is a function of the time since the last step, so a reading every 66.7 ms gives
 * the numbers of four steps at 60 Hz.
 */
export const stepMeter = (previous: MeterState | undefined, reading: AudioLevelReading, now: number): MeterState => {
  const before = previous ?? { rmsDb: LEVEL_FLOOR_DB, peakDb: LEVEL_FLOOR_DB, peakAt: 0, at: now };
  const elapsed = previous ? Math.min(MAX_STEP_MS, Math.max(0, now - previous.at)) : FRAME_MS;
  const keep = (reading.rmsDb > before.rmsDb ? RISE_KEEP : FALL_KEEP) ** (elapsed / FRAME_MS);
  let rmsDb = before.rmsDb * keep + reading.rmsDb * (1 - keep);
  if (Math.abs(rmsDb - reading.rmsDb) < SNAP_DB) {
    rmsDb = reading.rmsDb;
  }
  const holdExpired = now - before.peakAt > PEAK_HOLD_MS;
  const peakDb = reading.peakDb >= before.peakDb || holdExpired ? reading.peakDb : before.peakDb;
  const peakAt = reading.peakDb >= before.peakDb ? now : before.peakAt;
  return { rmsDb, peakDb, peakAt, at: now };
};
