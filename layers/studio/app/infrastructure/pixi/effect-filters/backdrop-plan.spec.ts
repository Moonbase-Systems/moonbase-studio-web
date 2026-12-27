import { describe, expect, it } from 'vitest';

import { createDefaultEffect } from '../../../models/effects';
import { backdropRegion, blurKernel, planBackdrop, textureSide } from './backdrop-plan';

const glass = (radius: number, enabled = true) => ({
  ...createDefaultEffect('backdrop-blur', 'g'),
  enabled,
  parameters: { radius },
});

const corners = (x: number, y: number, width: number, height: number) =>
  [
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height],
  ] as const;

describe('planBackdrop', () => {
  it('takes the radius of the first enabled effect, clamped', () => {
    expect(planBackdrop([glass(10, false), glass(24), glass(3)])).toBe(24);
    expect(planBackdrop([glass(999)])).toBe(200);
  });

  it('is null for a radius that changes nothing', () => {
    expect(planBackdrop([glass(0)])).toBeNull();
    expect(planBackdrop([glass(Number.NaN)])).toBeNull();
    expect(planBackdrop([])).toBeNull();
  });
});

describe('blurKernel', () => {
  it('has passes whose variances make up the sigma, and the reach of Program Output', () => {
    const { steps, reach } = blurKernel(24);

    // One 5-tap pass of this kernel has the variance (step * 1.29229 * ...)^2 per unit of step.
    expect(steps[0]).toBeCloseTo(24 / 1.29229 / Math.sqrt(1.328125), 10);
    expect(steps.slice(1)).toEqual([steps[0]! / 2, steps[0]! / 4, steps[0]! / 8]);
    expect(reach).toBe(steps.reduce((sum, step) => sum + Math.ceil(2 * step) + 1, 0));
  });
});

describe('backdropRegion', () => {
  const frame = { width: 640, height: 360 };

  it('grows the bounds of the box by the reach of the blur', () => {
    expect(backdropRegion(corners(100.5, 40, 20, 10), 8, frame)).toEqual({ x: 91, y: 31, width: 39, height: 28 });
  });

  it('ends at the frame', () => {
    expect(backdropRegion(corners(-10, 350, 30, 30), 50, frame)).toEqual({ x: 0, y: 299, width: 71, height: 61 });
  });

  it('is null for a box that is nowhere in the frame', () => {
    expect(backdropRegion(corners(640, 0, 10, 10), 50, frame)).toBeNull();
    expect(backdropRegion(corners(0, -10, 10, 10), 50, frame)).toBeNull();
    expect(backdropRegion(corners(Number.NaN, 0, 10, 10), 50, frame)).toBeNull();
  });

  it('keeps textures in steps', () => {
    expect([1, 64, 65].map(textureSide)).toEqual([64, 64, 128]);
  });
});
