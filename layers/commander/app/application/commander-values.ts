import { FADER_DB_MAX, FADER_DB_MIN, TRIM_DB_MAX, TRIM_DB_MIN } from '../../../studio/app/models/audio.domain';
import * as effects from '../../../studio/app/models/audio-effect.domain';
import type { CommanderRange } from '../models/commander-profile.domain';

/** A value and the way it lies on a fader or a ring. */
export type ValueScale = {
  min: number;
  max: number;
  /** One step of an encoder. */
  step: number;
  /** One step as a part of the way, for a scale where equal steps of the value make no sense. */
  stepPosition?: number;
  centered: boolean;
  toPosition(value: number): number;
  toValue(position: number): number;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Ranges travel as whole numbers: hundredths of the unit of the value. */
export const RANGE_UNIT = 100;

/** Points of a mixing desk fader: position, dB. Three quarters up is 0 dB, and the useful part has the most room. */
const TAPER: readonly (readonly [number, number])[] = [
  [0, FADER_DB_MIN],
  [0.25, -30],
  [0.5, -12],
  [0.75, 0],
  [1, FADER_DB_MAX],
];

/** Reads `points` at `at`, taking the column `from` to the column `to`. */
const interpolate = (at: number, from: 0 | 1, to: 0 | 1): number => {
  const last = TAPER.length - 1;
  const next = TAPER.findIndex((point) => at <= point[from]);
  const upper = TAPER[next === -1 ? last : Math.max(1, next)]!;
  const lower = TAPER[(next === -1 ? last : Math.max(1, next)) - 1]!;
  const part = (at - lower[from]) / (upper[from] - lower[from]);
  return lower[to] + clamp(part, 0, 1) * (upper[to] - lower[to]);
};

const round = (value: number) => Math.round(value * 100) / 100;

const linear = (min: number, max: number, step: number, centered = false): ValueScale => ({
  min,
  max,
  step,
  centered,
  toPosition: (value) => (max > min ? clamp((value - min) / (max - min), 0, 1) : 0),
  toValue: (position) => round(min + clamp(position, 0, 1) * (max - min)),
});

const fader: ValueScale = {
  min: FADER_DB_MIN,
  max: FADER_DB_MAX,
  step: 0.5,
  centered: false,
  toPosition: (db) => interpolate(clamp(db, FADER_DB_MIN, FADER_DB_MAX), 1, 0),
  toValue: (position) => round(interpolate(clamp(position, 0, 1), 0, 1)),
};

/** Frequencies: every octave has the same length. */
const octaves = (min: number, max: number): ValueScale => {
  const span = Math.log(max / min);
  return {
    min,
    max,
    step: 1,
    stepPosition: 1 / 120,
    centered: false,
    toPosition: (value) => clamp(Math.log(clamp(value, min, max) / min) / span, 0, 1),
    toValue: (position) => Math.round(min * Math.exp(clamp(position, 0, 1) * span)),
  };
};

/** Ranges of the parameters of the effects, by the type of the effect. */
const PARAMETERS: Record<effects.AudioEffectType, Record<string, ValueScale>> = {
  'eq-band': {
    frequencyHz: octaves(effects.EQ_FREQUENCY_MIN, effects.EQ_FREQUENCY_MAX),
    gainDb: linear(effects.EQ_GAIN_MIN, effects.EQ_GAIN_MAX, 0.5, true),
    q: linear(effects.EQ_Q_MIN, effects.EQ_Q_MAX, 0.1),
  },
  'high-pass': {
    frequencyHz: octaves(effects.HPF_FREQUENCY_MIN, effects.HPF_FREQUENCY_MAX),
    q: linear(effects.HPF_Q_MIN, effects.HPF_Q_MAX, 0.1),
  },
  compressor: {
    thresholdDb: linear(effects.COMPRESSOR_THRESHOLD_MIN, effects.COMPRESSOR_THRESHOLD_MAX, 0.5),
    kneeDb: linear(effects.COMPRESSOR_KNEE_MIN, effects.COMPRESSOR_KNEE_MAX, 1),
    ratio: linear(effects.COMPRESSOR_RATIO_MIN, effects.COMPRESSOR_RATIO_MAX, 0.5),
    attackMs: linear(effects.COMPRESSOR_ATTACK_MIN, effects.COMPRESSOR_ATTACK_MAX, 1),
    releaseMs: linear(effects.COMPRESSOR_RELEASE_MIN, effects.COMPRESSOR_RELEASE_MAX, 5),
    makeupDb: linear(effects.COMPRESSOR_MAKEUP_MIN, effects.COMPRESSOR_MAKEUP_MAX, 0.5),
  },
  'noise-gate': {
    thresholdDb: linear(effects.GATE_THRESHOLD_MIN, effects.GATE_THRESHOLD_MAX, 0.5),
    attackMs: linear(effects.GATE_ATTACK_MIN, effects.GATE_ATTACK_MAX, 1),
    holdMs: linear(effects.GATE_HOLD_MIN, effects.GATE_HOLD_MAX, 10),
    releaseMs: linear(effects.GATE_RELEASE_MIN, effects.GATE_RELEASE_MAX, 10),
    rangeDb: linear(effects.GATE_RANGE_MIN, effects.GATE_RANGE_MAX, 1),
  },
  limiter: {
    ceilingDb: linear(effects.LIMITER_CEILING_MIN, effects.LIMITER_CEILING_MAX, 0.5),
    releaseMs: linear(effects.LIMITER_RELEASE_MIN, effects.LIMITER_RELEASE_MAX, 5),
    lookaheadMs: linear(effects.LIMITER_LOOKAHEAD_MIN, effects.LIMITER_LOOKAHEAD_MAX, 1),
  },
};

/** Parameters of an effect that a fader or an encoder can move. */
export const effectParameters = (type: effects.AudioEffectType): string[] => Object.keys(PARAMETERS[type]);

export type ScaleName = 'fader' | 'master' | 'pan' | 'trim';

const NATURAL: Record<ScaleName, ValueScale> = {
  fader,
  master: linear(0, 1, 0.02),
  pan: linear(-1, 1, 0.05, true),
  trim: linear(TRIM_DB_MIN, TRIM_DB_MAX, 0.5, true),
};

/** The scale of a mapping: its own range when it has one, or the natural range of the value. */
export const scaleOf = (name: ScaleName, range: CommanderRange | null): ValueScale => inRange(NATURAL[name], range);

/** `null`: the effect has no such parameter. */
export const parameterScale = (
  type: effects.AudioEffectType,
  parameter: string,
  range: CommanderRange | null,
): ValueScale | null => {
  const natural = PARAMETERS[type][parameter];
  return natural ? inRange(natural, range) : null;
};

const inRange = (natural: ValueScale, range: CommanderRange | null): ValueScale => {
  if (!range || range.max <= range.min) {
    return natural;
  }
  const min = range.min / RANGE_UNIT;
  const max = range.max / RANGE_UNIT;
  const step = range.step > 0 ? range.step / RANGE_UNIT : (max - min) / 100;
  if (range.curve === 'linear') {
    return linear(min, max, step, natural.centered);
  }
  const [low, high] = [fader.toPosition(min), fader.toPosition(max)];
  return {
    min,
    max,
    step,
    centered: natural.centered,
    toPosition: (value) => clamp((fader.toPosition(value) - low) / (high - low), 0, 1),
    toValue: (position) => clamp(fader.toValue(low + clamp(position, 0, 1) * (high - low)), min, max),
  };
};

/** The value after an input of a hand, kept inside the scale. */
export const moveValue = (
  scale: ValueScale,
  value: number,
  input: { type: 'steps'; steps: number } | { type: 'position'; position: number },
): number =>
  input.type === 'position'
    ? scale.toValue(input.position)
    : scale.stepPosition
      ? scale.toValue(scale.toPosition(value) + input.steps * scale.stepPosition)
      : round(clamp(value + input.steps * scale.step, scale.min, scale.max));

export const dbText = (db: number): string => `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;

export const panText = (pan: number): string => {
  const percent = Math.round(Math.abs(pan) * 100);
  return percent === 0 ? 'C' : `${pan < 0 ? 'L' : 'R'} ${percent}`;
};

export const percentText = (part: number): string => `${Math.round(part * 100)}%`;
