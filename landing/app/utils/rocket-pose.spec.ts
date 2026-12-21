import { describe, expect, it } from 'vitest';

import { damp, idleSpin, mixPose, poseFromRect, smoothstep, STAGE_CAMERA_DISTANCE, stageFov } from './rocket-pose';

describe('rocket pose', () => {
  it('makes one unit at z = 0 one CSS pixel', () => {
    const half = Math.tan((stageFov(900) * Math.PI) / 360) * STAGE_CAMERA_DISTANCE;
    expect(half * 2).toBeCloseTo(900);
  });

  it('stands the engines on the bottom middle of the rectangle, y up', () => {
    const pose = poseFromRect({ x: 900, y: 100, width: 40, height: 500 }, 1440, 900);
    expect(pose).toEqual({ x: 200, y: -150, height: 500, spin: 0, tiltX: 0, tiltZ: 0 });
  });

  it('mixes every field of two poses', () => {
    const a = { x: 0, y: 0, height: 100, spin: 0, tiltX: 0, tiltZ: 0 };
    const b = { x: 10, y: -20, height: 300, spin: 2, tiltX: 1, tiltZ: -1 };
    expect(mixPose(a, b, 0.5)).toEqual({ x: 5, y: -10, height: 200, spin: 1, tiltX: 0.5, tiltZ: -0.5 });
    expect(mixPose(a, b, 1)).toEqual(b);
  });

  it('smooths the ends and stays in 0..1', () => {
    expect([-1, 0, 0.5, 1, 2].map(smoothstep)).toEqual([0, 0, 0.5, 1, 1]);
  });

  it('damps the same way at any frame rate', () => {
    const oneStep = damp(0, 1, 4, 0.1);
    const twoSteps = damp(damp(0, 1, 4, 0.05), 1, 4, 0.05);
    expect(twoSteps).toBeCloseTo(oneStep);
    expect(damp(0, 1, 4, 0)).toBe(0);
  });

  it('spins with the clock', () => {
    expect(idleSpin(4)).toBe(1);
  });
});
