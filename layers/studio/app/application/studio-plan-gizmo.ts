/**
 * Rotation of the view camera of the studio plan in world space (camera to world), as a quaternion.
 * Plain numbers: Three.js types do not leave infrastructure/three (ADR-009, ADR-013).
 */
export type StudioPlanRotation = { readonly x: number; readonly y: number; readonly z: number; readonly w: number };

export type StudioPlanAxisId = 'x' | 'y' | 'z';

export type StudioPlanGizmoAxis = {
  id: StudioPlanAxisId;
  /** End of the axis in the gizmo box, px from the top left corner (y grows down, as in SVG). */
  end: { x: number; y: number };
  /** +1 points straight at the viewer, -1 straight away. */
  depth: number;
  facing: 'toward' | 'away';
};

export const STUDIO_PLAN_GIZMO = { sizePx: 72, reachPx: 24, endPx: 16 } as const;

const EPSILON = 1e-6;
const AXIS_ORDER: readonly StudioPlanAxisId[] = ['x', 'y', 'z'];

/** A unit quaternion; a zero or non-finite one counts as no rotation. */
const normalized = (rotation: StudioPlanRotation): StudioPlanRotation => {
  const { x, y, z, w } = rotation;
  const length = Math.hypot(x, y, z, w);
  if (!Number.isFinite(length) || length < 1e-9) {
    return { x: 0, y: 0, z: 0, w: 1 };
  }
  return { x: x / length, y: y / length, z: z / length, w: w / length };
};

/** The three world axes as seen by the view camera, the farthest first (draw order). */
export function studioPlanGizmoAxes(
  rotation: StudioPlanRotation,
  box: { sizePx: number; reachPx: number } = STUDIO_PLAN_GIZMO,
): StudioPlanGizmoAxis[] {
  const { x, y, z, w } = normalized(rotation);
  // Rows of the rotation matrix camera -> world: world axis i in camera terms (right, up, toward viewer).
  const rows: readonly (readonly [number, number, number])[] = [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ];
  const centre = box.sizePx / 2;
  const axes = AXIS_ORDER.map((id, index): StudioPlanGizmoAxis => {
    const [right, up, depth] = rows[index] as readonly [number, number, number];
    return {
      id,
      end: { x: centre + box.reachPx * right, y: centre - box.reachPx * up },
      depth,
      facing: depth < -EPSILON ? 'away' : 'toward',
    };
  });
  // Array.prototype.sort is stable, so a tie keeps the x, y, z order.
  return axes.sort((a, b) => (Math.abs(a.depth - b.depth) <= EPSILON ? 0 : a.depth - b.depth));
}

/** Equal within `epsilon` on every component (the renderer reports a rotation only when it changed). */
export function sameStudioPlanRotation(
  a: StudioPlanRotation | null,
  b: StudioPlanRotation,
  epsilon = EPSILON,
): boolean {
  return (
    a !== null &&
    Math.abs(a.x - b.x) <= epsilon &&
    Math.abs(a.y - b.y) <= epsilon &&
    Math.abs(a.z - b.z) <= epsilon &&
    Math.abs(a.w - b.w) <= epsilon
  );
}
