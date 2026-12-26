/**
 * The `.cube` 3D LUT of the `lut` effect (`element-effects.md`, wave B). Strict: what Studio
 * accepts here is what both renderers draw.
 */
import type { Rgb } from './effect-math';

export type CubeLut = {
  /** Points per axis, 2..65. */
  size: number;
  domainMin: Rgb;
  domainMax: Rgb;
  /** `size³` RGB triples; lattice point (i, j, k) is row `i + size * j + size * size * k`. */
  table: Float32Array;
};

export const CUBE_LUT_MIN_SIZE = 2;
export const CUBE_LUT_MAX_SIZE = 65;

const NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

/** Exactly `count` finite numbers, or `null`. */
const numbers = (tokens: readonly string[], count: number): number[] | null => {
  if (tokens.length !== count || !tokens.every((token) => NUMBER.test(token))) {
    return null;
  }
  const values = tokens.map(Number);
  return values.every((value) => Number.isFinite(Math.fround(value))) ? values : null;
};

const triple = (tokens: readonly string[]): Rgb | null => numbers(tokens, 3) as Rgb | null;

/** `null` for anything that is not a valid 3D LUT. */
export const parseCubeLut = (text: string): CubeLut | null => {
  let size: number | null = null;
  let domainMin: Rgb | null = null;
  let domainMax: Rgb | null = null;
  let titled = false;
  let table: Float32Array | null = null;
  let rows = 0;

  for (const raw of text.replace(/^\uFEFF/, '').split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) {
      continue;
    }
    const tokens = line.split(/\s+/);
    const keyword = tokens[0]!;
    const values = tokens.slice(1);

    if (/^[A-Za-z_]/.test(keyword)) {
      // Keywords come before the table, each once.
      if (rows > 0) {
        return null;
      }
      if (keyword === 'TITLE' && !titled) {
        titled = true;
      } else if (keyword === 'LUT_3D_SIZE' && size === null) {
        const value = values.length === 1 && /^\d+$/.test(values[0]!) ? Number(values[0]) : 0;
        if (value < CUBE_LUT_MIN_SIZE || value > CUBE_LUT_MAX_SIZE) {
          return null;
        }
        size = value;
      } else if (keyword === 'LUT_3D_INPUT_RANGE' && !domainMin && !domainMax) {
        // What DaVinci Resolve writes: one domain for all three channels.
        const range = numbers(values, 2);
        if (!range) {
          return null;
        }
        const [low, high] = range as [number, number];
        domainMin = [low, low, low];
        domainMax = [high, high, high];
      } else if (keyword === 'DOMAIN_MIN' && !domainMin) {
        domainMin = triple(values);
        if (!domainMin) {
          return null;
        }
      } else if (keyword === 'DOMAIN_MAX' && !domainMax) {
        domainMax = triple(values);
        if (!domainMax) {
          return null;
        }
      } else {
        return null;
      }
      continue;
    }

    const row = triple(tokens);
    if (!row || size === null || rows >= size ** 3) {
      return null;
    }
    table ??= new Float32Array(size ** 3 * 3);
    table.set(row, rows * 3);
    rows += 1;
  }

  const min: Rgb = domainMin ?? [0, 0, 0];
  const max: Rgb = domainMax ?? [1, 1, 1];
  if (size === null || !table || rows !== size ** 3 || min.some((value, axis) => max[axis]! <= value)) {
    return null;
  }
  return { size, domainMin: min, domainMax: max, table };
};

/** Trilinear interpolation of the table at a color. The result is not clamped. */
export const sampleCubeLut = ({ size, domainMin, domainMax, table }: CubeLut, rgb: Rgb): Rgb => {
  const axes = [0, 1, 2].map((axis) => {
    const unit = (rgb[axis]! - domainMin[axis]!) / (domainMax[axis]! - domainMin[axis]!);
    const p = Math.min(1, Math.max(0, unit)) * (size - 1);
    const low = Math.min(Math.floor(p), size - 2);
    return { low, f: p - low };
  });
  const [x, y, z] = axes as [(typeof axes)[0], (typeof axes)[0], (typeof axes)[0]];
  const out: [number, number, number] = [0, 0, 0];
  for (let corner = 0; corner < 8; corner += 1) {
    const di = corner & 1;
    const dj = (corner >> 1) & 1;
    const dk = (corner >> 2) & 1;
    const weight = (di ? x.f : 1 - x.f) * (dj ? y.f : 1 - y.f) * (dk ? z.f : 1 - z.f);
    const offset = (x.low + di + size * (y.low + dj) + size * size * (z.low + dk)) * 3;
    for (let channel = 0; channel < 3; channel += 1) {
      out[channel]! += weight * table[offset + channel]!;
    }
  }
  return out;
};
