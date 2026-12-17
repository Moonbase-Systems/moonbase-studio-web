import type { RuntimeStats } from '../models/bridge/contract.generated';

/** How a reading looks: fine, worth a glance, or a problem. `none` when there is no reading. */
export type MonitorLevel = 'ok' | 'warn' | 'bad' | 'none';

export type MonitorRowId = 'fps' | 'bitrate' | 'speed' | 'dropped' | 'cpu' | 'memory';

export type MonitorRow = {
  id: MonitorRowId;
  /** `null` when Bridge sent `null` or nothing yet. The panel shows an empty value, not zero. */
  value: number | null;
  level: MonitorLevel;
};

export type RuntimeMonitor = {
  rows: MonitorRow[];
  /** Bridge runs the stream, but no sample came for `STALE_AFTER_MS`. */
  stale: boolean;
  /** Bitrate samples for the sparkline, oldest first. `null` gaps stay. */
  bitrateHistory: (number | null)[];
};

export const STALE_AFTER_MS = 3000;

/** Samples the dropped-frame warning looks back over. */
const DROP_WINDOW = 10;

const level = (value: number | null, warn: (v: number) => boolean, bad: (v: number) => boolean): MonitorLevel => {
  if (value === null) {
    return 'none';
  }
  if (bad(value)) {
    return 'bad';
  }
  return warn(value) ? 'warn' : 'ok';
};

/**
 * Rows of the monitoring panel from the samples Bridge sent (STU-18).
 *
 * Thresholds: FPS under 95 % of the target warns, under 80 % is bad; speed under 0.98× warns,
 * under 0.9× is bad; frames dropped in the last ten seconds warn; CPU over 80 % warns, over 95 % is bad.
 */
export const runtimeMonitor = (input: {
  stats: readonly RuntimeStats[];
  /** `settings.outputProfile.frameRate`. */
  targetFps: number;
  /** Session is `running` or `stopping`. */
  running: boolean;
  now: number;
}): RuntimeMonitor => {
  const { stats, targetFps } = input;
  const last = stats.at(-1) ?? null;
  const recent = stats.slice(-DROP_WINDOW);
  const firstDropped = recent.find((sample) => sample.droppedFrames !== null)?.droppedFrames ?? null;
  const lastDropped = last?.droppedFrames ?? null;
  const recentDrops = firstDropped !== null && lastDropped !== null ? Math.max(0, lastDropped - firstDropped) : 0;

  const fps = last?.fps ?? null;
  const speed = last?.speed ?? null;
  const cpu = last?.cpuPercent ?? null;

  const rows: MonitorRow[] = [
    {
      id: 'fps',
      value: fps,
      level: level(
        fps,
        (v) => v < targetFps * 0.95,
        (v) => v < targetFps * 0.8,
      ),
    },
    { id: 'bitrate', value: last?.bitrateKbps ?? null, level: last?.bitrateKbps == null ? 'none' : 'ok' },
    {
      id: 'speed',
      value: speed,
      level: level(
        speed,
        (v) => v < 0.98,
        (v) => v < 0.9,
      ),
    },
    {
      id: 'dropped',
      value: lastDropped,
      level: lastDropped === null ? 'none' : recentDrops > 0 ? 'warn' : 'ok',
    },
    {
      id: 'cpu',
      value: cpu,
      level: level(
        cpu,
        (v) => v > 80,
        (v) => v > 95,
      ),
    },
    { id: 'memory', value: last?.memoryBytes ?? null, level: last?.memoryBytes == null ? 'none' : 'ok' },
  ];

  const lastAt = last ? Date.parse(last.at) : Number.NaN;
  const stale = input.running && (!last || !Number.isFinite(lastAt) || input.now - lastAt > STALE_AFTER_MS);

  return { rows, stale, bitrateHistory: stats.map((sample) => sample.bitrateKbps) };
};
