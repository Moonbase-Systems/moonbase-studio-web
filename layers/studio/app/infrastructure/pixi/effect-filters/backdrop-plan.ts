/**
 * The numbers of `backdrop-blur` (`element-effects.md`, wave B): the blur's passes and the part of
 * the frame one element needs. Pure, and the same as in Program Output (`backdrop.rs`).
 */
import { type ElementEffect, liveEffect } from '../../../models/effects';
import { clampedEffectParameters } from '../../../models/effects/effect-math';
import type { Box } from './effect-geometry';
import { SIGMA_PER_STRENGTH } from './effect-plan';

/** Sigma of the blur in output pixels, `null` when the element changes nothing under itself. */
export const planBackdrop = (effects: readonly ElementEffect[]): number | null => {
  const effect = liveEffect(effects, 'backdrop-blur');
  const radius = effect ? clampedEffectParameters('backdrop-blur', effect.parameters)?.radius : undefined;
  return radius ? radius : null;
};

export type BlurKernel = {
  /** Distance between taps in each pass of one axis, in pixels. */
  steps: readonly number[];
  /** How far the passes of one axis read, in whole pixels. */
  reach: number;
};

/** The passes of Pixi's `BlurFilter` that are close to a Gaussian of this standard deviation. */
export const blurKernel = (sigma: number): BlurKernel => {
  // The passes' variances add up: 1 + 1/4 + 1/16 + 1/64.
  const first = sigma / SIGMA_PER_STRENGTH / Math.sqrt(1.328125);
  const steps = [first, first / 2, first / 4, first / 8];
  // The two outer taps of each pass, and a neighbor for the linear filtering.
  const reach = steps.reduce((sum, step) => sum + Math.ceil(2 * step) + 1, 0);
  return { steps, reach };
};

/**
 * The part of the frame to blur for a box with these corners in frame pixels: its bounds, with a
 * pixel for the antialiasing, grown by `reach`, cut to the frame. A tap beyond it reads its edge,
 * which at the frame's border repeats the frame's edge pixel. `null` when the box is nowhere in the
 * frame.
 */
export const backdropRegion = (
  corners: readonly (readonly [number, number])[],
  reach: number,
  frame: { width: number; height: number },
): Box | null => {
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  if (![...xs, ...ys].every(Number.isFinite)) {
    return null;
  }
  const [minX, minY, maxX, maxY] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  if (maxX <= 0 || maxY <= 0 || minX >= frame.width || minY >= frame.height) {
    return null;
  }
  const grow = reach + 1;
  const clamp = (value: number, high: number) => Math.min(high, Math.max(0, value));
  const x = clamp(Math.floor(minX) - grow, frame.width);
  const y = clamp(Math.floor(minY) - grow, frame.height);
  const width = clamp(Math.ceil(maxX) + grow, frame.width) - x;
  const height = clamp(Math.ceil(maxY) + grow, frame.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
};

/** Textures are kept while a region stays within them, so a moving element does not remake them. */
export const textureSide = (length: number): number => Math.ceil(length / 64) * 64;
