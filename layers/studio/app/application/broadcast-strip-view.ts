import type { RtmpState, RuntimeStats } from '../models/bridge/contract.generated';
import { STALE_AFTER_MS } from './runtime-monitor';

export type BroadcastLink = 'offline' | 'idle' | 'connecting' | 'paused' | 'lost' | 'simulated' | 'unstable' | 'stable';

export type BroadcastStripView = {
  fps: number | null;
  bitrateMbps: number | null;
  /** Share of frames lost in the last 10 samples, `null` without a counter. */
  lostPercent: number | null;
  link: BroadcastLink;
};

/** Samples the loss looks back over, like the readout of the options. */
export const BROADCAST_WINDOW = 10;

/** FFmpeg `speed` under this value means the stream falls behind (same as the options readout). */
const SLOW_SPEED = 0.98;

/** Frames lost over the window: growth of the two counters, a restart of `ffmpeg` counts as zero. */
const lostPercentOf = (recent: readonly RuntimeStats[]): number | null => {
  const growth = (read: (sample: RuntimeStats) => number | null | undefined): number | null => {
    const values = recent.map(read).filter((value): value is number => typeof value === 'number');
    if (values.length === 0) {
      return null;
    }
    return Math.max(0, values[values.length - 1]! - values[0]!);
  };
  const dropped = growth((sample) => sample.droppedFrames);
  const skipped = growth((sample) => sample.encoderSkippedFrames);
  if (dropped === null && skipped === null) {
    return null;
  }
  const lost = (dropped ?? 0) + (skipped ?? 0);
  const sent = recent.slice(1).reduce((sum, sample) => sum + (sample.fps ?? 0), 0);
  return sent + lost === 0 ? 0 : (lost / (sent + lost)) * 100;
};

/** The numbers and the link word of the stream strip above the Studio plan. */
export const broadcastStripView = (input: {
  connected: boolean;
  stats: readonly RuntimeStats[];
  rtmp: RtmpState | null;
  simulated: boolean;
  now: number;
}): BroadcastStripView => {
  if (!input.connected) {
    return { fps: null, bitrateMbps: null, lostPercent: null, link: 'offline' };
  }
  const last = input.stats.at(-1) ?? null;
  const lostPercent = lostPercentOf(input.stats.slice(-BROADCAST_WINDOW));
  const view = {
    fps: last?.fps ?? null,
    bitrateMbps: last?.bitrateKbps != null ? last.bitrateKbps / 1000 : null,
    lostPercent,
  };

  const { rtmp } = input;
  if (rtmp === null || rtmp === 'idle') {
    return { ...view, link: 'idle' };
  }
  if (rtmp === 'connecting' || rtmp === 'paused') {
    return { ...view, link: rtmp };
  }
  if (rtmp === 'error') {
    return { ...view, link: 'lost' };
  }
  if (input.simulated) {
    return { ...view, link: 'simulated' };
  }
  const lastAt = last ? Date.parse(last.at) : Number.NaN;
  const stale = !last || !Number.isFinite(lastAt) || input.now - lastAt > STALE_AFTER_MS;
  const slow = last?.speed != null && last.speed < SLOW_SPEED;
  const lossy = lostPercent !== null && lostPercent >= 1;
  return { ...view, link: stale || slow || lossy ? 'unstable' : 'stable' };
};
