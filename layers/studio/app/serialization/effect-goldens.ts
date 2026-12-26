/**
 * Golden pixels of the per-pixel effects that need no position. Bridge tests draw each input as a
 * solid layer and compare what they read back. Written by `pnpm bridge:fixtures`.
 */
import {
  createDefaultChromaKeyEffect,
  createDefaultColorCorrectionEffect,
  createDefaultLumaKeyEffect,
  type ElementEffectOfType,
} from '../models/effects';
import { chromaKeyPixel, colorCorrectionPixel, lumaKeyPixel, type Rgba } from '../models/effects/effect-math';

type GoldenType = 'chroma-key' | 'luma-key' | 'color-correction';
type ParametersOf<T extends GoldenType> = ElementEffectOfType<T>['parameters'];

export type EffectGolden<T extends GoldenType = GoldenType> = {
  [K in T]: { type: K; parameters: ParametersOf<K>; input: number[]; output: number[] };
}[T];

/** Inputs are 8-bit values, so a texture holds them exactly. */
type Bytes = readonly [number, number, number, number?];

const round = (x: number): number => Math.round(x * 1e6) / 1e6;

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

export const effectGoldens = (): EffectGolden[] => [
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
];
