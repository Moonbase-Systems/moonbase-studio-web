/**
 * Golden pixels of the per-pixel effects that need no position. Bridge tests draw each input as a
 * solid layer and compare what they read back. Written by `pnpm bridge:fixtures`.
 */
import {
  createDefaultChromaKeyEffect,
  createDefaultColorCorrectionEffect,
  createDefaultDuotoneEffect,
  createDefaultLumaKeyEffect,
  type ElementEffectOfType,
} from '../models/effects';
import { parseCubeLut } from '../models/effects/cube-lut';
import {
  chromaKeyPixel,
  colorCorrectionPixel,
  duotonePixel,
  lumaKeyPixel,
  lutPixel,
  type Rgba,
} from '../models/effects/effect-math';
import type { AssetId } from '../models/ids.domain';

type GoldenType = 'chroma-key' | 'luma-key' | 'color-correction' | 'duotone';
type ParametersOf<T extends GoldenType> = ElementEffectOfType<T>['parameters'];

export type EffectGolden<T extends GoldenType = GoldenType> = {
  [K in T]: { type: K; parameters: ParametersOf<K>; input: number[]; output: number[] };
}[T];

/** A LUT travels as the text of its file, which Bridge writes to disk; it has no asset id here. */
export type LutGolden = {
  type: 'lut';
  parameters: { intensity: number };
  cube: string;
  input: number[];
  output: number[];
};

/** Inputs are 8-bit values, so a texture holds them exactly. */
type Bytes = readonly [number, number, number, number?];

const round = (x: number): number => Math.round(x * 1e6) / 1e6;

/** A `.cube` file of `size`³ points; `value` takes a lattice point as 0..1 per axis. */
const cubeFile = (
  size: number,
  value: (r: number, g: number, b: number) => readonly number[],
  header: readonly string[] = [],
): string => {
  const rows: string[] = [];
  for (let k = 0; k < size; k += 1) {
    for (let j = 0; j < size; j += 1) {
      for (let i = 0; i < size; i += 1) {
        rows.push(value(i / (size - 1), j / (size - 1), k / (size - 1)).join(' '));
      }
    }
  }
  return `${[`LUT_3D_SIZE ${size}`, ...header, ...rows].join('\n')}\n`;
};

const IDENTITY_CUBE = cubeFile(2, (r, g, b) => [r, g, b]);
const INVERTING_CUBE = cubeFile(2, (r, g, b) => [1 - r, 1 - g, 1 - b]);
/** Curved and mixing channels, on a domain narrower than 0..1, so inputs outside it are clamped. */
const WARPED_CUBE = cubeFile(3, (r, g, b) => [round(g * g), round(0.2 + 0.6 * b), round((r + g) / 2)], [
  'DOMAIN_MIN 0.1 0 0.2',
  'DOMAIN_MAX 0.9 1 0.8',
]);

const lutGoldens = (cases: readonly (readonly [Bytes, string, number])[]): LutGolden[] =>
  cases.map(([[r, g, b, a = 255], cube, intensity]) => {
    const input: Rgba = [r / 255, g / 255, b / 255, a / 255];
    const output = lutPixel(input, parseCubeLut(cube), { assetId: 'golden' as AssetId, intensity }).map(round);
    return { type: 'lut', parameters: { intensity }, cube, input: input.map(round), output };
  });

const goldens = <T extends GoldenType>(
  type: T,
  base: ParametersOf<T>,
  draw: (input: Rgba, parameters: ParametersOf<T>) => Rgba,
  cases: readonly (readonly [Bytes, Partial<ParametersOf<T>>])[],
): EffectGolden<T>[] =>
  cases.map(([[r, g, b, a = 255], changes]) => {
    const input: Rgba = [r / 255, g / 255, b / 255, a / 255];
    const parameters = { ...base, ...changes } as ParametersOf<T>;
    const output = draw(input, parameters).map(round);
    return { type, parameters, input: input.map(round), output } as EffectGolden<T>;
  });

export const effectGoldens = (): (EffectGolden | LutGolden)[] => [
  ...goldens('chroma-key', { ...createDefaultChromaKeyEffect('golden').parameters, mode: 'chroma' }, chromaKeyPixel, [
    [[0, 255, 0], {}],
    [[255, 0, 0], {}],
    [[224, 172, 140], {}],
    [[90, 180, 90], {}],
    [[60, 200, 70], { similarity: 0.2, smoothness: 1, spill: 1 }],
    [[0, 255, 0], { similarity: 0, smoothness: 0, spill: 1 }],
    [[255, 0, 255], { similarity: 1, smoothness: 1, spill: 0 }],
    [[128, 128, 128], { spill: 1 }],
    [[40, 90, 230], { keyColor: '#0000ff' }],
    [[200, 60, 40, 128], {}],
    [[0, 255, 0, 128], { similarity: 0, smoothness: 0, spill: 1 }],
  ]),
  ...goldens('chroma-key', { ...createDefaultChromaKeyEffect('golden').parameters, mode: 'color' }, chromaKeyPixel, [
    [[0, 255, 0], {}],
    [[255, 255, 255], {}],
    [[51, 51, 51], { keyColor: '#000000', similarity: 0.2, smoothness: 0.2 }],
    [[102, 102, 102], { keyColor: '#000000', similarity: 0.2, smoothness: 0.4 }],
    [[30, 220, 40], { similarity: 0.1, smoothness: 0.1 }],
    [[0, 255, 0], { similarity: 0, smoothness: 0 }],
    [[255, 0, 0], { similarity: 1, smoothness: 1 }],
    [[255, 255, 255, 128], {}],
    [[102, 102, 102, 128], { keyColor: '#000000', similarity: 0.2, smoothness: 0.4, spill: 1 }],
  ]),
  ...goldens('luma-key', createDefaultLumaKeyEffect('golden').parameters, lumaKeyPixel, [
    [[0, 0, 0], {}],
    [[255, 255, 255], {}],
    [[38, 38, 38], {}],
    [[51, 51, 51], { threshold: 0.2 }],
    [[0, 0, 0], { threshold: 0, smoothness: 0 }],
    [[255, 255, 255], { threshold: 1, smoothness: 1 }],
    [[128, 128, 128], { threshold: 0, smoothness: 1 }],
    [[255, 255, 255], { inverted: true }],
    [[0, 0, 0], { inverted: true }],
    [[200, 40, 40], { threshold: 0.2, smoothness: 0.3 }],
    [[60, 120, 200, 128], { threshold: 0.2, smoothness: 0.6 }],
    [[60, 120, 200, 128], { threshold: 0.2, smoothness: 0.6, inverted: true }],
  ]),
  ...goldens('color-correction', createDefaultColorCorrectionEffect('golden').parameters, colorCorrectionPixel, [
    [[51, 102, 153], {}],
    [[51, 102, 153], { brightness: 0.2 }],
    [[51, 102, 153], { brightness: -1 }],
    [[51, 102, 153], { contrast: 1 }],
    [[51, 102, 153], { contrast: -1 }],
    [[255, 0, 0], { saturation: -1 }],
    [[153, 102, 77], { saturation: 1 }],
    [[255, 0, 0], { hue: 120 }],
    [[200, 80, 40], { hue: -180 }],
    [[128, 128, 128], { temperature: 1 }],
    [[10, 128, 250], { temperature: -1 }],
    [[64, 128, 192], { gamma: 3 }],
    [[192, 224, 255], { gamma: 0.1 }],
    [[90, 140, 60], { brightness: 0.1, contrast: 0.3, saturation: -0.4, hue: 45, gamma: 1.8, temperature: 0.5 }],
    [[51, 102, 153, 128], { brightness: 0.2, saturation: 0.5 }],
  ]),
  ...goldens('duotone', createDefaultDuotoneEffect('golden').parameters, duotonePixel, [
    [[0, 0, 0], {}],
    [[255, 255, 255], {}],
    [[128, 128, 128], {}],
    [[255, 0, 0], {}],
    [[0, 255, 0], { amount: 0.5 }],
    [[0, 0, 255], { shadowColor: '#2b1a0e', highlightColor: '#f5e6c8' }],
    [[90, 140, 60], { shadowColor: '#FF0000', highlightColor: '#00ffff', amount: 0.75 }],
    [[200, 80, 40], { amount: 0 }],
    [[60, 120, 200, 128], {}],
    [[255, 255, 255, 0], {}],
  ]),
  ...lutGoldens([
    [[51, 102, 153], IDENTITY_CUBE, 1],
    [[200, 80, 40, 128], IDENTITY_CUBE, 1],
    [[51, 102, 153], INVERTING_CUBE, 1],
    [[255, 0, 0], INVERTING_CUBE, 0.5],
    [[10, 128, 250], INVERTING_CUBE, 0],
    [[60, 120, 200, 128], INVERTING_CUBE, 1],
    [[128, 128, 128], WARPED_CUBE, 1],
    [[255, 255, 255], WARPED_CUBE, 1],
    [[0, 0, 0], WARPED_CUBE, 1],
    [[64, 192, 100], WARPED_CUBE, 1],
    [[180, 60, 220], WARPED_CUBE, 0.6],
    [[90, 200, 120, 0], WARPED_CUBE, 1],
  ]),
];
