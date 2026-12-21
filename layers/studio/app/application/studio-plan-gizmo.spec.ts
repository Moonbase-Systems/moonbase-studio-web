import { describe, expect, it } from 'vitest';

import { sameStudioPlanRotation, STUDIO_PLAN_GIZMO, studioPlanGizmoAxes } from './studio-plan-gizmo';

const NONE = { x: 0, y: 0, z: 0, w: 1 };
// The quaternions of the start views, from Three.js 0.187.0 (`lookAt` from `perspectivePose`, `up = (0, 1, 0)`
// and from above the room centre, `up = (0, 0, -1)`).
const PERSPECTIVE = { x: -0.27166, y: -0.25611, z: -0.07525, w: 0.92463 };
const TOP = { x: -0.70711, y: 0, z: 0, w: 0.70711 };

const byId = (rotation: Parameters<typeof studioPlanGizmoAxes>[0], box?: Parameters<typeof studioPlanGizmoAxes>[1]) => {
  const axes = studioPlanGizmoAxes(rotation, box);
  const find = (id: string) => axes.find((axis) => axis.id === id)!;
  return { order: axes.map((axis) => axis.id), x: find('x'), y: find('y'), z: find('z') };
};

const expectAxis = (
  axis: ReturnType<typeof byId>['x'],
  end: [number, number],
  depth: number,
  facing: 'toward' | 'away',
) => {
  expect(axis.end.x).toBeCloseTo(end[0], 2);
  expect(axis.end.y).toBeCloseTo(end[1], 2);
  expect(axis.depth).toBeCloseTo(depth, 3);
  expect(axis.facing).toBe(facing);
};

describe('studioPlanGizmoAxes', () => {
  it('draws the Z axis in the middle, toward the viewer, for a camera without rotation', () => {
    const result = byId(NONE);
    expectAxis(result.x, [60, 36], 0, 'toward');
    expectAxis(result.y, [36, 12], 0, 'toward');
    expectAxis(result.z, [36, 36], 1, 'toward');
    expect(result.order).toEqual(['x', 'y', 'z']);
  });

  it('turns the Z axis away from the viewer after half a turn around Y', () => {
    const result = byId({ x: 0, y: 1, z: 0, w: 0 });
    expectAxis(result.x, [12, 36], 0, 'toward');
    expectAxis(result.y, [36, 12], 0, 'toward');
    expectAxis(result.z, [36, 36], -1, 'away');
    expect(result.order).toEqual(['z', 'x', 'y']);
  });

  it('shows the start perspective: X away, Y and Z toward the viewer', () => {
    const result = byId(PERSPECTIVE);
    expectAxis(result.x, [56.58, 29.32], -0.4327, 'away');
    expectAxis(result.y, [36, 15.81], 0.5409, 'toward');
    expectAxis(result.z, [48.35, 47.13], 0.7212, 'toward');
    expect(result.order).toEqual(['x', 'y', 'z']);
  });

  it('shows the top view: X right, Z down, Y in the middle drawn last', () => {
    const result = byId(TOP);
    expectAxis(result.x, [60, 36], 0, 'toward');
    expectAxis(result.y, [36, 36], 1, 'toward');
    expectAxis(result.z, [36, 60], 0, 'toward');
    expect(result.order).toEqual(['x', 'z', 'y']);
  });

  it('normalizes the quaternion', () => {
    expect(byId({ x: 0, y: 0, z: 0, w: 2 })).toEqual(byId(NONE));
  });

  it('treats a zero or non-finite quaternion as no rotation', () => {
    expect(byId({ x: 0, y: 0, z: 0, w: 0 })).toEqual(byId(NONE));
    const broken = byId({ x: Number.NaN, y: 0, z: 0, w: 1 });
    expect(broken).toEqual(byId(NONE));
    expect(Number.isNaN(broken.x.end.x)).toBe(false);
  });

  it('does not hard-code the box', () => {
    const result = byId(NONE, { sizePx: 100, reachPx: 40 });
    expectAxis(result.x, [90, 50], 0, 'toward');
    expectAxis(result.y, [50, 10], 0, 'toward');
    expectAxis(result.z, [50, 50], 1, 'toward');
  });

  it.each([
    ['half turn', { x: 0, y: 1, z: 0, w: 0 }],
    ['perspective', PERSPECTIVE],
    ['top', TOP],
    ['any', { x: 0.3, y: -0.5, z: 0.2, w: 0.8 }],
  ])('keeps the ends inside the reach and the axes orthonormal (%s)', (_name, rotation) => {
    const axes = studioPlanGizmoAxes(rotation);
    const centre = STUDIO_PLAN_GIZMO.sizePx / 2;
    for (const axis of axes) {
      expect(Math.hypot(axis.end.x - centre, axis.end.y - centre)).toBeLessThanOrEqual(
        STUDIO_PLAN_GIZMO.reachPx + 1e-9,
      );
    }
    expect(axes.reduce((sum, axis) => sum + axis.depth ** 2, 0)).toBeCloseTo(1, 3);
  });
});

describe('sameStudioPlanRotation', () => {
  it('is false without a previous rotation', () => {
    expect(sameStudioPlanRotation(null, NONE)).toBe(false);
  });

  it('tolerates a tiny difference only', () => {
    expect(sameStudioPlanRotation(NONE, { ...NONE })).toBe(true);
    expect(sameStudioPlanRotation(NONE, { ...NONE, x: 5e-7 })).toBe(true);
    expect(sameStudioPlanRotation(NONE, { ...NONE, x: 1e-5 })).toBe(false);
  });
});
