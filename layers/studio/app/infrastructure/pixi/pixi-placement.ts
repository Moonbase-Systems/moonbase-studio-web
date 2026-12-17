import { type BLEND_MODES, Container } from 'pixi.js';

import type { Appearance, BlendMode, Transform2D } from '../../models/common.domain';
import { placementForTransform } from './composition-geometry';

/** A placed element or group: `root` carries the transform, `flip` mirrors its content. */
export type TransformNode = {
  /** Placement, opacity, visibility, blend mode. */
  root: Container;
  /** Mirrors around the box centre so flipping does not move the box. */
  flip: Container;
};

export const toBlendMode = (blendMode: BlendMode | undefined): BLEND_MODES => blendMode ?? 'inherit';

/**
 * Places a node the way the preview draws it. Bridge must reproduce this placement, so the
 * layout fixtures for Bridge (`bridge-layout.ts`) call this same function.
 */
export const applyPlacement = (
  node: TransformNode,
  transform: Transform2D,
  appearance: Appearance,
  visible: boolean,
): void => {
  const placement = placementForTransform(transform);
  node.root.position.set(placement.x, placement.y);
  node.root.pivot.set(placement.pivotX, placement.pivotY);
  node.root.scale.set(placement.scaleX, placement.scaleY);
  node.root.rotation = placement.rotation;
  node.root.alpha = appearance.opacity;
  node.root.visible = visible;
  node.root.blendMode = toBlendMode(appearance.blendMode);

  const centreX = transform.width / 2;
  const centreY = transform.height / 2;
  node.flip.position.set(centreX, centreY);
  node.flip.pivot.set(centreX, centreY);
  node.flip.scale.set(transform.flipX ? -1 : 1, transform.flipY ? -1 : 1);
};

export const createTransformNode = (): TransformNode => {
  const root = new Container();
  const flip = new Container();
  root.addChild(flip);
  return { root, flip };
};
