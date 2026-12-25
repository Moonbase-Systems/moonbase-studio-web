import { FADER_DB_MAX, FADER_DB_MIN, TRIM_DB_MAX, TRIM_DB_MIN } from '../../../studio/app/models/audio.domain';
import type { CommanderRange } from '../models/commander-profile.domain';

/** A value and the way it lies on a fader or a ring. */
export type ValueScale = {
  min: number;
  max: number;
  /** One step of an encoder. */
  step: number;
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

export type ScaleName = 'fader' | 'master' | 'pan' | 'trim' | 'parameter';

const NATURAL: Record<ScaleName, ValueScale> = {
  fader,
  master: linear(0, 1, 0.02),
  pan: linear(-1, 1, 0.05, true),
  trim: linear(TRIM_DB_MIN, TRIM_DB_MAX, 0.5, true),
  parameter: linear(0, 1, 0.01),
};

/** The scale of a mapping: its own range when it has one, or the natural range of the value. */
export const scaleOf = (name: ScaleName, range: CommanderRange | null): ValueScale => {
  const natural = NATURAL[name];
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
    : round(clamp(value + input.steps * scale.step, scale.min, scale.max));

export const dbText = (db: number): string => `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;

export const panText = (pan: number): string => {
  const percent = Math.round(Math.abs(pan) * 100);
  return percent === 0 ? 'C' : `${pan < 0 ? 'L' : 'R'} ${percent}`;
};

export const percentText = (part: number): string => `${Math.round(part * 100)}%`;
