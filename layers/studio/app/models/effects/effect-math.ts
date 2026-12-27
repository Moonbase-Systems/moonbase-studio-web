/**
 * The per-pixel effect formulas of `moonbase-bridge/docs/element-effects.md`.
 *
 * The reference for the GLSL of the Pixi filters and the source of the golden file Bridge tests
 * against. Colors are straight (unpremultiplied) RGBA in 0..1. A pixel that ends fully transparent
 * is `[0, 0, 0, 0]`. An effect with a non-finite number or an unreadable key color changes nothing.
 */
import { type CubeLut, sampleCubeLut } from './cube-lut';
import type { ElementEffectOfType, ElementEffectType } from './index';

export type Rgb = readonly [number, number, number];
export type Rgba = readonly [number, number, number, number];
/** Rows of a 3x3 matrix: the result is `rows · color`. */
export type ColorMatrix = readonly [Rgb, Rgb, Rgb];

type ParametersOf<T extends ElementEffectType> = ElementEffectOfType<T>['parameters'];

type NumericKeys<P> = { [K in keyof P]-?: P[K] extends number ? K : never }[keyof P];

/** `[min, max]` of every numeric parameter. */
export const EFFECT_PARAMETER_RANGES: {
  [T in ElementEffectType]: Record<NumericKeys<ParametersOf<T>>, readonly [number, number]>;
} = {
  'chroma-key': { similarity: [0, 1], smoothness: [0, 1], spill: [0, 1] },
  'luma-key': { threshold: [0, 1], smoothness: [0, 1] },
  'color-correction': {
    brightness: [-1, 1],
    contrast: [-1, 1],
    saturation: [-1, 1],
    hue: [-180, 180],
    gamma: [0.1, 3],
    temperature: [-1, 1],
  },
  lut: { intensity: [0, 1] },
  duotone: { amount: [0, 1] },
  'backdrop-blur': { radius: [0, 200] },
  sharpen: { strength: [0, 2] },
  pixelate: { size: [1, 256] },
  blur: { radius: [0, 200] },
  vignette: { strength: [0, 1], size: [0, 1], softness: [0, 1] },
  feather: { amount: [0, 500] },
  mask: {},
  shadow: { offsetX: [-500, 500], offsetY: [-500, 500], blur: [0, 200], opacity: [0, 1] },
  glow: { blur: [0, 200], strength: [0, 4], opacity: [0, 1] },
  outline: { width: [0, 32], opacity: [0, 1] },
};

export const clamp = (x: number, min: number, max: number): number => Math.min(max, Math.max(min, x));

/**
 * The parameters with every number clamped to its range, or `null` when a number is not finite:
 * then the effect does nothing.
 */
export const clampedEffectParameters = <P extends object>(type: ElementEffectType, parameters: P): P | null => {
  const result: Record<string, unknown> = { ...(parameters as Record<string, unknown>) };
  const ranges: Record<string, readonly [number, number]> = EFFECT_PARAMETER_RANGES[type];
  for (const [key, [min, max]] of Object.entries(ranges)) {
    const value = result[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return null;
    }
    result[key] = clamp(value, min, max);
  }
  return result as P;
};

/** `#rrggbb` as 0..1, `null` for anything else. */
export const parseHexColor = (hex: string): Rgb | null => {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return match ? [parseInt(match[1]!, 16) / 255, parseInt(match[2]!, 16) / 255, parseInt(match[3]!, 16) / 255] : null;
};

export const luma = ([r, g, b]: Rgb): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** GLSL `smoothstep`; when `e1 <= e0` it is `step(e0, x)`. */
export const smoothstep = (e0: number, e1: number, x: number): number => {
  if (e1 <= e0) {
    return x < e0 ? 0 : 1;
  }
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

const mapRgb = ([r, g, b]: Rgb, step: (channel: number, index: 0 | 1 | 2) => number): Rgb => [
  step(r, 0),
  step(g, 1),
  step(b, 2),
];

const pixel = ([r, g, b]: Rgb, a: number): Rgba => (a > 0 ? [r, g, b, a] : [0, 0, 0, 0]);

/** The color and alpha of a texel; a transparent one has no color. */
const straight = ([r, g, b, a]: Rgba): { c: Rgb; a: number } => ({ c: a > 0 ? [r, g, b] : [0, 0, 0], a });

const cbcr = ([r, g, b]: Rgb): readonly [number, number] => [
  -0.114572 * r - 0.385428 * g + 0.5 * b,
  0.5 * r - 0.454153 * g - 0.045847 * b,
];

export const chromaKeyPixel = (input: Rgba, parameters: ParametersOf<'chroma-key'>): Rgba => {
  const p = clampedEffectParameters('chroma-key', parameters);
  const key = parseHexColor(parameters.keyColor);
  if (!p || !key) {
    return input;
  }
  const { c, a } = straight(input);

  if (p.mode === 'color') {
    const d = Math.hypot(c[0] - key[0], c[1] - key[1], c[2] - key[2]) / Math.sqrt(3);
    return pixel(c, a * smoothstep(p.similarity, p.similarity + p.smoothness, d));
  }

  const [cb, cr] = cbcr(c);
  const [keyCb, keyCr] = cbcr(key);
  const d = Math.hypot(cb - keyCb, cr - keyCr);
  const t = 0.5 * p.similarity;
  const keep = smoothstep(t, t + 0.5 * p.smoothness, d);
  const clean = smoothstep(t, t + 0.5 * p.spill, d);
  const gray = luma(c);
  const cleaned = mapRgb(c, (channel) => mix(gray, channel, clean));
  return pixel(cleaned, a * keep);
};

export const lumaKeyPixel = (input: Rgba, parameters: ParametersOf<'luma-key'>): Rgba => {
  const p = clampedEffectParameters('luma-key', parameters);
  if (!p) {
    return input;
  }
  const { c, a } = straight(input);
  const keep = smoothstep(p.threshold, p.threshold + p.smoothness, luma(c));
  return pixel(c, a * (p.inverted ? 1 - keep : keep));
};

/** Turns a color around the gray axis. */
export const hueRotationMatrix = (degrees: number): ColorMatrix => {
  const angle = (degrees * Math.PI) / 180;
  const k = 1 / 3;
  const s = Math.sqrt(1 / 3) * Math.sin(angle);
  const co = Math.cos(angle);
  const same = co + (1 - co) * k;
  const minus = (1 - co) * k - s;
  const plus = (1 - co) * k + s;
  return [
    [same, minus, plus],
    [plus, same, minus],
    [minus, plus, same],
  ];
};

export const colorCorrectionPixel = (input: Rgba, parameters: ParametersOf<'color-correction'>): Rgba => {
  const p = clampedEffectParameters('color-correction', parameters);
  if (!p) {
    return input;
  }
  const { c: source, a } = straight(input);
  let c = mapRgb(source, (x) => x + p.brightness);
  c = mapRgb(c, (x) => (x - 0.5) * (1 + p.contrast) + 0.5);
  const gray = luma(c);
  c = mapRgb(c, (x) => mix(gray, x, 1 + p.saturation));
  const [rowR, rowG, rowB] = hueRotationMatrix(p.hue);
  const [r, g, b] = c;
  const dot = (row: Rgb): number => row[0] * r + row[1] * g + row[2] * b;
  const warmth = 0.1 * p.temperature;
  const turned: Rgb = [dot(rowR) + warmth, dot(rowG), dot(rowB) - warmth];
  return pixel(
    mapRgb(turned, (x) => Math.pow(clamp(x, 0, 1), 1 / p.gamma)),
    a,
  );
};

/** `lut` is `null` while the file is missing or is not a LUT: the effect does nothing. */
export const lutPixel = (input: Rgba, lut: CubeLut | null, parameters: ParametersOf<'lut'>): Rgba => {
  const p = clampedEffectParameters('lut', parameters);
  if (!p || !lut) {
    return input;
  }
  const { c, a } = straight(input);
  const graded = sampleCubeLut(lut, c);
  return pixel(
    mapRgb(c, (x, i) => mix(x, clamp(graded[i], 0, 1), p.intensity)),
    a,
  );
};

export const duotonePixel = (input: Rgba, parameters: ParametersOf<'duotone'>): Rgba => {
  const p = clampedEffectParameters('duotone', parameters);
  const shadow = parseHexColor(parameters.shadowColor);
  const highlight = parseHexColor(parameters.highlightColor);
  if (!p || !shadow || !highlight) {
    return input;
  }
  const { c, a } = straight(input);
  const t = luma(c);
  return pixel(
    mapRgb(c, (x, i) => mix(x, mix(shadow[i], highlight[i], t), p.amount)),
    a,
  );
};

/**
 * The frame under an element with a backdrop blur. `coverage` is that of the element's box at this
 * pixel, `opacity` the element's times the group's. All four channels of the frame are mixed.
 */
export const backdropBlurMix = (frame: Rgba, blurred: Rgba, coverage: number, opacity: number): Rgba => {
  const k = clamp(coverage * opacity, 0, 1);
  if (!Number.isFinite(k)) {
    return frame;
  }
  return [
    mix(frame[0], blurred[0], k),
    mix(frame[1], blurred[1], k),
    mix(frame[2], blurred[2], k),
    mix(frame[3], blurred[3], k),
  ];
};

/** `u`, `v` are the pixel's place in the element box, 0..1. */
export const vignettePixel = (input: Rgba, u: number, v: number, parameters: ParametersOf<'vignette'>): Rgba => {
  const p = clampedEffectParameters('vignette', parameters);
  if (!p) {
    return input;
  }
  const { c, a } = straight(input);
  const d = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2) / Math.sqrt(2);
  const edge = 1 - p.size;
  const f = smoothstep(edge, edge + Math.max(p.softness, 0.001), d);
  const darkened = mapRgb(c, (x) => x * (1 - p.strength * f));
  return pixel(darkened, a);
};

/** `x`, `y` are the pixel's place in the element box in box units, 0..width and 0..height. */
export const featherPixel = (
  input: Rgba,
  x: number,
  y: number,
  width: number,
  height: number,
  parameters: ParametersOf<'feather'>,
): Rgba => {
  const p = clampedEffectParameters('feather', parameters);
  if (!p || p.amount === 0) {
    return input;
  }
  const { c, a } = straight(input);
  const m = Math.min(x, width - x, y, height - y);
  return pixel(c, a * smoothstep(0, p.amount, m));
};

/**
 * What the alpha of a pixel is multiplied by. `red` and `alpha` belong to the mask texel stretched
 * over the element box; outside the box they are not read.
 */
export const maskCoverage = (red: number, alpha: number, insideBox: boolean, inverted: boolean): number => {
  if (!insideBox) {
    return inverted ? 1 : 0;
  }
  const coverage = red * alpha;
  return inverted ? 1 - coverage : coverage;
};
