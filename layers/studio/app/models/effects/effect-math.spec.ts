import { describe, expect, it } from 'vitest';

import type { AssetId } from '../ids.domain';
import { parseCubeLut } from './cube-lut';
import {
  backdropBlurMix,
  chromaKeyPixel,
  clampedEffectParameters,
  colorCorrectionPixel,
  duotonePixel,
  featherPixel,
  luma,
  lumaKeyPixel,
  lutPixel,
  maskCoverage,
  parseHexColor,
  type Rgba,
  smoothstep,
  vignettePixel,
} from './effect-math';
import {
  createDefaultChromaKeyEffect,
  createDefaultColorCorrectionEffect,
  createDefaultDuotoneEffect,
  createDefaultLutEffect,
} from './index';

const expectPixel = (actual: Rgba, expected: Rgba) => {
  actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index]!, 5));
};

const chroma = createDefaultChromaKeyEffect('a').parameters;
const color = createDefaultColorCorrectionEffect('b').parameters;
const correct = (input: Rgba, changes: Partial<typeof color>) => colorCorrectionPixel(input, { ...color, ...changes });
const gray = (value: number, alpha = 1): Rgba => [value, value, value, alpha];

describe('effect math helpers', () => {
  it('weighs luma by Rec. 709', () => {
    expect(luma([1, 0, 0])).toBeCloseTo(0.2126);
    expect(luma([1, 1, 1])).toBeCloseTo(1);
  });

  it('is a step when the edges do not rise', () => {
    expect(smoothstep(0, 1, 0.25)).toBeCloseTo(0.15625);
    expect(smoothstep(0.5, 0.5, 0.49)).toBe(0);
    expect(smoothstep(0.5, 0.5, 0.5)).toBe(1);
    expect(smoothstep(0.6, 0.4, 0.5)).toBe(0);
  });

  it('reads #rrggbb', () => {
    expect(parseHexColor('#FF8000')).toEqual([1, 128 / 255, 0]);
    expect(parseHexColor('green')).toBeNull();
  });

  it('clamps numbers to their range and gives up on a non-finite one', () => {
    expect(clampedEffectParameters('pixelate', { size: 0 })).toEqual({ size: 1 });
    expect(clampedEffectParameters('feather', { amount: 900 })).toEqual({ amount: 500 });
    expect(clampedEffectParameters('blur', { radius: Number.NaN })).toBeNull();
    expectPixel(correct(gray(0.5), { brightness: Number.POSITIVE_INFINITY }), gray(0.5));
    expectPixel(correct([0.2, 0.4, 0.6, 1], { saturation: -5 }), correct([0.2, 0.4, 0.6, 1], { saturation: -1 }));
  });
});

describe('chroma key', () => {
  it('removes the key color and keeps a far one', () => {
    expectPixel(chromaKeyPixel([0, 1, 0, 1], chroma), [0, 0, 0, 0]);
    expectPixel(chromaKeyPixel([1, 0, 0, 0.5], chroma), [1, 0, 0, 0.5]);
  });

  it('turns spill into gray of the same luma', () => {
    const parameters = { ...chroma, similarity: 0, smoothness: 0, spill: 1 };
    expectPixel(chromaKeyPixel([0, 1, 0, 1], parameters), gray(0.7152));
  });

  it('compares the whole color in mode color', () => {
    const parameters = { ...chroma, mode: 'color' as const, keyColor: '#000000', similarity: 0.2, smoothness: 0.4 };
    // The distance of a gray from black is the gray: halfway up the step.
    expectPixel(chromaKeyPixel(gray(0.4), parameters), gray(0.4, 0.5));
  });

  it('changes nothing with an unreadable key color', () => {
    expectPixel(chromaKeyPixel([0, 1, 0, 1], { ...chroma, keyColor: 'lime' }), [0, 1, 0, 1]);
  });
});

describe('luma key', () => {
  const parameters = { threshold: 0.1, smoothness: 0.2, inverted: false };

  it('removes dark pixels, and bright ones when inverted', () => {
    expectPixel(lumaKeyPixel(gray(0.15, 0.5), parameters), gray(0.15, 0.078125));
    expectPixel(lumaKeyPixel(gray(0.15, 0.5), { ...parameters, inverted: true }), gray(0.15, 0.421875));
    expectPixel(lumaKeyPixel(gray(0.1), parameters), [0, 0, 0, 0]);
  });
});

describe('color correction', () => {
  it('adds brightness, then stretches around the middle', () => {
    expectPixel(correct([0.2, 0.4, 0.6, 1], { brightness: 0.1 }), [0.3, 0.5, 0.7, 1]);
    expectPixel(correct([0.2, 0.4, 0.6, 1], { contrast: 0.5 }), [0.05, 0.35, 0.65, 1]);
    expectPixel(correct(gray(0.5), { brightness: 0.2, contrast: 1 }), gray(0.9));
  });

  it('desaturates to luma and turns the hue', () => {
    expectPixel(correct([1, 0, 0, 1], { saturation: -1 }), gray(0.2126));
    expectPixel(correct([1, 0, 0, 1], { hue: 120 }), [0, 1, 0, 1]);
  });

  it('warms the picture and applies gamma last, keeping alpha', () => {
    expectPixel(correct(gray(0.5, 0.25), { temperature: 1 }), [0.6, 0.5, 0.4, 0.25]);
    expectPixel(correct(gray(0.25), { gamma: 2 }), gray(0.5));
  });
});

describe('effects that need a position', () => {
  it('darkens toward the corners', () => {
    const parameters = { strength: 0.5, size: 0.5, softness: 0.5 };
    expectPixel(vignettePixel(gray(0.8), 0.5, 0.5, parameters), gray(0.8));
    expectPixel(vignettePixel(gray(0.8), 0, 0, parameters), gray(0.4));
    // Middle of the right edge: d = 1 / sqrt(2).
    expectPixel(vignettePixel(gray(1), 1, 0.5, { strength: 1, size: 1, softness: 1 }), gray(0.207107));
  });

  it('feathers from the nearest box edge', () => {
    expectPixel(featherPixel(gray(1), 50, 25, 100, 50, { amount: 20 }), gray(1));
    expectPixel(featherPixel(gray(1), 90, 25, 100, 50, { amount: 20 }), gray(1, 0.5));
    expectPixel(featherPixel(gray(1), 0, 25, 100, 50, { amount: 20 }), [0, 0, 0, 0]);
    expectPixel(featherPixel(gray(1), 0, 25, 100, 50, { amount: 0 }), gray(1));
  });

  it('covers by red times alpha of the mask, or its opposite inside the box', () => {
    expect(maskCoverage(0.5, 0.5, true, false)).toBe(0.25);
    expect(maskCoverage(0.5, 0.5, true, true)).toBe(0.75);
    expect(maskCoverage(1, 1, false, false)).toBe(0);
    expect(maskCoverage(1, 1, false, true)).toBe(1);
  });
});

describe('lutPixel', () => {
  const inverting = parseCubeLut(
    ['LUT_3D_SIZE 2', '1 1 1', '0 1 1', '1 0 1', '0 0 1', '1 1 0', '0 1 0', '1 0 0', '0 0 0'].join('\n'),
  );
  const full = createDefaultLutEffect('lut', 'asset' as AssetId).parameters;

  it('mixes by the intensity and keeps the alpha', () => {
    expectPixel(lutPixel([0.2, 0.4, 0.9, 0.5], inverting, full), [0.8, 0.6, 0.1, 0.5]);
    expectPixel(lutPixel([0.2, 0.4, 0.9, 1], inverting, { ...full, intensity: 0.25 }), [0.35, 0.45, 0.7, 1]);
  });

  it('clamps the value of the table before the mix', () => {
    const hot = parseCubeLut(['LUT_3D_SIZE 2', ...Array.from({ length: 8 }, () => '2 -1 0.5')].join('\n'));
    expectPixel(lutPixel([0.5, 0.5, 0.5, 1], hot, { ...full, intensity: 0.5 }), [0.75, 0.25, 0.5, 1]);
  });

  it('does nothing without a table or with a broken intensity', () => {
    const input: Rgba = [0.2, 0.4, 0.9, 1];
    expect(lutPixel(input, null, full)).toBe(input);
    expect(lutPixel(input, inverting, { ...full, intensity: Number.NaN })).toBe(input);
  });
});

describe('duotonePixel', () => {
  const bw = { ...createDefaultDuotoneEffect('duo').parameters, shadowColor: '#000000', highlightColor: '#ffffff' };

  it('places the two colors along the luma', () => {
    // Pure red has a luma of 0.2126.
    expectPixel(duotonePixel([1, 0, 0, 0.5], bw), [0.2126, 0.2126, 0.2126, 0.5]);
    expectPixel(duotonePixel([1, 0, 0, 1], { ...bw, amount: 0.5 }), [0.6063, 0.1063, 0.1063, 1]);
    expectPixel(
      duotonePixel([0, 1, 0, 1], { ...bw, shadowColor: '#ff0000', highlightColor: '#0000ff' }),
      [0.2848, 0, 0.7152, 1],
    );
  });

  it('does nothing with a color it cannot read', () => {
    const input: Rgba = [0.2, 0.4, 0.9, 1];
    expect(duotonePixel(input, { ...bw, shadowColor: 'red' })).toBe(input);
    expect(duotonePixel(input, { ...bw, highlightColor: '#fff' })).toBe(input);
  });
});

describe('backdropBlurMix', () => {
  const frame: Rgba = [1, 0, 0.2, 1];
  const blurred: Rgba = [0, 1, 0.6, 1];

  it('mixes by the coverage of the box times the opacity', () => {
    expectPixel(backdropBlurMix(frame, blurred, 1, 1), blurred);
    expectPixel(backdropBlurMix(frame, blurred, 0, 1), frame);
    expectPixel(backdropBlurMix(frame, blurred, 0.5, 0.5), [0.75, 0.25, 0.3, 1]);
  });
});
