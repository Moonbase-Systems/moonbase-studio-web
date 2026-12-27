import type { Transform2D } from '../../models/common.domain';
import type { ElementEffectType } from '../../models/effects';
import { clamp, EFFECT_PARAMETER_RANGES } from '../../models/effects/effect-math';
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

/** The effect parameters that are lengths in output pixels (`element-effects.md`). */
const PIXEL_LENGTHS: Partial<Record<ElementEffectType, readonly string[]>> = {
  'backdrop-blur': ['radius'],
  blur: ['radius'],
  pixelate: ['size'],
  feather: ['amount'],
  shadow: ['offsetX', 'offsetY', 'blur'],
  glow: ['blur'],
  outline: ['width'],
};

/** A scaled length stays in its range: the project file does not take every value outside it. */
const scaleEffectLengths = (element: SceneElement, k: number): void => {
  for (const effect of element.effects) {
    const parameters = effect.parameters as Record<string, unknown>;
    const ranges: Record<string, readonly [number, number]> = EFFECT_PARAMETER_RANGES[effect.type];
    for (const key of PIXEL_LENGTHS[effect.type] ?? []) {
      const value = parameters[key];
      const [min, max] = ranges[key]!;
      if (typeof value === 'number') {
        parameters[key] = clamp(value * k, min, max);
      }
    }
  }
};

/**
 * Rescales every scene of `project` in place when the output frame changes from `from` to `to`.
 *
 * - Elements outside a group and the groups themselves are scaled. A group's members keep their
 *   transforms, because their group already carries them.
 * - The effect lengths in output pixels (blur radius, shadow offset, outline width and the like)
 *   follow, grouped or not.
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
      scaleEffectLengths(element, k);
    }
    for (const group of scene.groups) {
      scaleTransform(group.transform, k);
    }
  }
};
