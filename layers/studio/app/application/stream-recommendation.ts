import { AUTO_ENCODER, STREAM_LIMITS, type StreamService } from '../models/stream-output.domain';

/**
 * Turns what we know about this computer, the link and the service into stream settings.
 *
 * Pure: Bridge measures speed, Studio decides. Every number that is our own choice is a named
 * constant here, so it can change without touching the rest.
 */

export type StreamPriority = 'motion' | 'detail';

export type Size = { width: number; height: number };

/** Frames per second one stage reached at one frame size. */
export type SpeedSample = { width: number; height: number; fps: number };

export type BenchmarkInput = {
  render: SpeedSample[];
  encoders: { id: string; samples: SpeedSample[] }[];
};

export type RecommendationInput = {
  service: StreamService;
  priority: StreamPriority;
  /** Upload speed the operator typed, in Mb/s. `null` = not known. */
  uploadMbps: number | null;
  /** A bitrate a real link test proved (a later slice). Replaces the typed speed. */
  provenVideoKbps: number | null;
  frame: Size;
  audioBitrateKbps: number;
  /** Bridge's order, most preferred first. Empty without Bridge. */
  encoders: { id: string; hardware: boolean }[];
  rendererSoftware: boolean;
  displays: Size[];
  logicalCores: number | null;
  benchmark: BenchmarkInput | null;
};

export type RecommendationWarning =
  | 'estimate'
  | 'upload_unknown'
  | 'link_too_slow'
  | 'computer_too_slow'
  | 'software_encoder'
  | 'software_renderer';

export type Recommendation = {
  width: number;
  height: number;
  frameRate: 30 | 60;
  bitrateKbps: number;
  /** `auto` when the pick is Bridge's first encoder, so a project stays portable. */
  encoder: string;
  /** The encoder actually picked. `null` without Bridge. */
  encoderId: string | null;
  keyframeIntervalSec: 2;
  audioBitrateKbps: number;
  basis: 'measured' | 'estimate';
  warnings: RecommendationWarning[];
};

export type StreamTarget = { shortSide: 720 | 1080 | 1440; frameRate: 30 | 60 };

export type BitrateRange = { min: number; good: number };

export type TargetKey = '1440p60' | '1440p30' | '1080p60' | '1080p30' | '720p60' | '720p30';

export const targetKey = (target: StreamTarget): TargetKey => `${target.shortSide}p${target.frameRate}` as TargetKey;

/**
 * Video bitrate in kb/s per service and target.
 *
 * YouTube: minimum and recommended H.264 values, CBR, keyframe 2 s
 * (support.google.com/youtube/answer/2853702). Twitch: the 6000 ceiling comes from OBS's
 * rtmp-services list. The Twitch `good` values match third-party summaries of Twitch's own
 * guidelines; Twitch's page could not be opened to confirm them. The Twitch `min` values are our
 * own choice. A custom server uses the Twitch row because its limits are unknown.
 */
const TWITCH_ROW: Partial<Record<TargetKey, BitrateRange>> = {
  '1080p60': { min: 4500, good: 6000 },
  '1080p30': { min: 3000, good: 4500 },
  '720p60': { min: 3000, good: 4500 },
  '720p30': { min: 1500, good: 3000 },
};

export const SERVICE_BITRATES: Record<StreamService, Partial<Record<TargetKey, BitrateRange>>> = {
  twitch: TWITCH_ROW,
  custom: TWITCH_ROW,
  youtube: {
    '1440p60': { min: 8000, good: 34000 },
    '1440p30': { min: 7000, good: 21000 },
    '1080p60': { min: 6000, good: 17000 },
    '1080p30': { min: 5000, good: 14000 },
    '720p60': { min: 3000, good: 8000 },
    '720p30': { min: 3000, good: 8000 },
  },
};

const T = (shortSide: StreamTarget['shortSide'], frameRate: StreamTarget['frameRate']): StreamTarget => ({
  shortSide,
  frameRate,
});

export const LADDERS: Record<StreamPriority, StreamTarget[]> = {
  motion: [T(1440, 60), T(1080, 60), T(720, 60), T(1080, 30), T(720, 30)],
  detail: [T(1440, 60), T(1440, 30), T(1080, 60), T(1080, 30), T(720, 60), T(720, 30)],
};

/** [product choice] Speed we ask for as a multiple of the target fps. Software must leave half the CPU to the game. */
export const HARDWARE_MARGIN = 1.5;
export const SOFTWARE_MARGIN = 2;
/** [product choice] Share of the upload speed we use. The rest is a reserve. */
export const UPLOAD_SHARE = 0.7;
/** [product choice] Cap when the upload speed is not known. */
export const UNKNOWN_UPLOAD_CAP_KBPS = 6000;
export const YOUTUBE_AUDIO_MAX_KBPS = 160;
export const FALLBACK_MIN_KBPS = 500;
/** Software encoders get 30 fps up to 1080p only with this many logical cores. */
export const SOFTWARE_STRONG_CORES = 8;

export const KEYFRAME_INTERVAL_SEC = 2;

const even = (value: number): number => Math.max(2, Math.round(value / 2) * 2);

/** Same aspect ratio, short side set to `shortSide`, both sides even. */
export const scaledFrame = (frame: Size, shortSide: number): Size => {
  const short = Math.min(frame.width, frame.height);
  if (!(short > 0)) {
    return { width: even(shortSide), height: even(shortSide) };
  }
  const k = shortSide / short;
  return { width: even(frame.width * k), height: even(frame.height * k) };
};

/**
 * Speed at a frame size nobody measured. A measurement with at least as many pixels counts as is
 * (the highest fps among those). Otherwise the largest one is scaled by pixels.
 */
export const speedAt = (samples: SpeedSample[], pixels: number): number | null => {
  const valid = samples.filter((sample) => sample.fps > 0 && sample.width > 0 && sample.height > 0);
  if (valid.length === 0 || !(pixels > 0)) {
    return null;
  }
  const covering = valid.filter((sample) => sample.width * sample.height >= pixels);
  if (covering.length > 0) {
    return Math.max(...covering.map((sample) => sample.fps));
  }
  const largest = valid.reduce((best, sample) =>
    sample.width * sample.height > best.width * best.height ? sample : best,
  );
  return (largest.fps * largest.width * largest.height) / pixels;
};

/**
 * Render and encode run one after the other in this estimate, which is pessimistic on purpose:
 * they share the GPU and memory. Written as `r*e/(r+e)` so exact multiples compare exactly.
 */
export const passesSpeed = (renderFps: number, encodeFps: number, targetFps: number, margin: number): boolean =>
  renderFps > 0 && encodeFps > 0 && (renderFps * encodeFps) / (renderFps + encodeFps) >= margin * targetFps;

const floorTo100 = (value: number): number => Math.floor(value / 100) * 100;

const rungOf = (target: StreamTarget, ratesOf: Partial<Record<TargetKey, BitrateRange>>): BitrateRange | null =>
  ratesOf[targetKey(target)] ?? null;

/** Video bitrate the link allows, in kb/s. */
const usableKbps = (input: RecommendationInput): number => {
  if (input.provenVideoKbps !== null) {
    return Math.floor(input.provenVideoKbps);
  }
  if (input.uploadMbps === null) {
    return UNKNOWN_UPLOAD_CAP_KBPS;
  }
  return Math.floor(input.uploadMbps * 1000 * UPLOAD_SHARE) - input.audioBitrateKbps;
};

const hasBenchmark = (benchmark: BenchmarkInput | null): benchmark is BenchmarkInput =>
  benchmark !== null && benchmark.render.length > 0 && benchmark.encoders.some((entry) => entry.samples.length > 0);

/** Highest target without a measurement. */
const estimatedCeiling = (input: RecommendationInput, hardware: boolean): StreamTarget => {
  if (input.encoders.length === 0) {
    return T(1080, 30);
  }
  if (input.rendererSoftware) {
    return T(720, 30);
  }
  if (hardware) {
    return T(1080, 60);
  }
  return (input.logicalCores ?? 0) >= SOFTWARE_STRONG_CORES ? T(1080, 30) : T(720, 30);
};

/** Hardware encoders first, each group in Bridge's order. */
const orderedEncoders = (encoders: RecommendationInput['encoders']): RecommendationInput['encoders'] => [
  ...encoders.filter((encoder) => encoder.hardware),
  ...encoders.filter((encoder) => !encoder.hardware),
];

type Pick = { target: StreamTarget; encoder: RecommendationInput['encoders'][number] | null };

const pickMeasured = (
  input: RecommendationInput,
  benchmark: BenchmarkInput,
  usable: number,
  rates: Partial<Record<TargetKey, BitrateRange>>,
): { pick: Pick | null; linkOk: boolean } => {
  const maxDisplayShort = Math.max(0, ...input.displays.map((display) => Math.min(display.width, display.height)));
  let linkOk = false;
  for (const target of LADDERS[input.priority]) {
    const range = rungOf(target, rates);
    if (!range || (target.shortSide >= 1440 && maxDisplayShort < 1440)) {
      continue;
    }
    if (usable < range.min) {
      continue;
    }
    linkOk = true;
    const size = scaledFrame(input.frame, target.shortSide);
    const pixels = size.width * size.height;
    const renderFps = speedAt(benchmark.render, pixels);
    if (renderFps === null) {
      continue;
    }
    for (const encoder of orderedEncoders(input.encoders)) {
      const samples = benchmark.encoders.find((entry) => entry.id === encoder.id)?.samples ?? [];
      const encodeFps = speedAt(samples, pixels);
      if (encodeFps === null) {
        continue;
      }
      const margin = encoder.hardware ? HARDWARE_MARGIN : SOFTWARE_MARGIN;
      if (passesSpeed(renderFps, encodeFps, target.frameRate, margin)) {
        return { pick: { target, encoder }, linkOk };
      }
    }
  }
  return { pick: null, linkOk };
};

const pickEstimated = (
  input: RecommendationInput,
  usable: number,
  rates: Partial<Record<TargetKey, BitrateRange>>,
): { pick: Pick | null; linkOk: boolean } => {
  const encoder = orderedEncoders(input.encoders)[0] ?? null;
  const ceiling = estimatedCeiling(input, encoder?.hardware ?? false);
  let linkOk = false;
  for (const target of LADDERS[input.priority]) {
    const range = rungOf(target, rates);
    // Without a measurement 1440p is never proposed.
    if (!range || target.shortSide >= 1440 || usable < range.min) {
      continue;
    }
    linkOk = true;
    if (target.shortSide <= ceiling.shortSide && target.frameRate <= ceiling.frameRate) {
      return { pick: { target, encoder }, linkOk };
    }
  }
  return { pick: null, linkOk };
};

export const recommendStream = (input: RecommendationInput): Recommendation => {
  const rates = SERVICE_BITRATES[input.service];
  const usable = usableKbps(input);
  const measured = hasBenchmark(input.benchmark);
  const warnings: RecommendationWarning[] = [];

  const { pick, linkOk } =
    measured && input.benchmark
      ? pickMeasured(input, input.benchmark, usable, rates)
      : pickEstimated(input, usable, rates);

  const first = input.encoders[0] ?? null;
  let target: StreamTarget;
  let encoder: RecommendationInput['encoders'][number] | null;
  let bitrate: number;
  if (pick) {
    target = pick.target;
    encoder = pick.encoder;
    const range = rungOf(target, rates);
    bitrate = floorTo100(Math.min(range?.good ?? usable, usable));
  } else {
    target = T(720, 30);
    encoder = first;
    const good = rungOf(target, rates)?.good ?? usable;
    bitrate = Math.max(FALLBACK_MIN_KBPS, floorTo100(Math.min(good, usable)));
    warnings.push(linkOk ? 'computer_too_slow' : 'link_too_slow');
  }
  bitrate = Math.min(Math.max(bitrate, STREAM_LIMITS.videoBitrateKbps.min), STREAM_LIMITS.videoBitrateKbps.max);

  if (!measured) {
    warnings.push('estimate');
  }
  if (input.uploadMbps === null && input.provenVideoKbps === null) {
    warnings.push('upload_unknown');
  }
  if (encoder && !encoder.hardware) {
    warnings.push('software_encoder');
  }
  if (input.rendererSoftware) {
    warnings.push('software_renderer');
  }

  const size = scaledFrame(input.frame, target.shortSide);
  const audio =
    input.service === 'youtube' ? Math.min(input.audioBitrateKbps, YOUTUBE_AUDIO_MAX_KBPS) : input.audioBitrateKbps;
  return {
    width: size.width,
    height: size.height,
    frameRate: target.frameRate,
    bitrateKbps: bitrate,
    encoder: !encoder || encoder.id === first?.id ? AUTO_ENCODER : encoder.id,
    encoderId: encoder?.id ?? null,
    keyframeIntervalSec: KEYFRAME_INTERVAL_SEC,
    audioBitrateKbps: audio,
    basis: measured ? 'measured' : 'estimate',
    warnings,
  };
};
