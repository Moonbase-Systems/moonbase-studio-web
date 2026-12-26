import type { Transform2D } from '../../models/common.domain';
import type { Project } from '../../models/project.domain';
import type { SceneElement } from '../../models/scene-element.domain';

type Size = { width: number; height: number };

const shortSide = (size: Size): number => Math.min(size.width, size.height);

/**
 * Factor that keeps the picture the same relative size when the frame changes. The short side
 * decides, so 1080p to 720p is 2/3 and a portrait frame behaves the same way.
 */
export const layoutScaleFactor = (from: Size, to: Size): number => shortSide(to) / shortSide(from);

/**
 * Scales a placement about the frame's top-left corner.
 *
 * The box keeps its width and height. Only `scaleX`, `scaleY` and the position change. The
 * preview draws a box at `x + anchorX * width` and scales it about that anchor, so the anchor
 * term keeps the scaled box in the right place (`placementForTransform`).
 */
const scaleTransform = (transform: Transform2D, k: number): void => {
  transform.x = k * transform.x + (k - 1) * transform.anchorX * transform.width;
  transform.y = k * transform.y + (k - 1) * transform.anchorY * transform.height;
  transform.scaleX *= k;
  transform.scaleY *= k;
};

const scaleBlur = (element: SceneElement, k: number): void => {
  for (const effect of element.effects) {
    if (effect.type === 'blur' || effect.type === 'backdrop-blur') {
      effect.parameters.radius *= k;
    }
  }
};

/**
 * Rescales every scene of `project` in place when the output frame changes from `from` to `to`.
 *
 * - Elements outside a group and the groups themselves are scaled. A group's members keep their
 *   transforms, because their group already carries them.
 * - A blur or backdrop blur radius is in output pixels, so it follows, grouped or not.
 * - Corner radius, crop and text settings stay: they belong to the element or its source and
 *   already scale with it.
 *
 * Changing the output profile by hand does not call this. Only the automatic setup does.
 */
export const scaleProjectLayout = (project: Pick<Project, 'scenes'>, from: Size, to: Size): void => {
  const k = layoutScaleFactor(from, to);
  if (!Number.isFinite(k) || k <= 0 || k === 1) {
    return;
  }
  for (const scene of project.scenes) {
    for (const element of scene.elements) {
      if (element.parentGroupId === null) {
        scaleTransform(element.transform, k);
      }
      scaleBlur(element, k);
    }
    for (const group of scene.groups) {
      scaleTransform(group.transform, k);
    }
  }
};
