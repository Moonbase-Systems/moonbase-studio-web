import { type Camera, type OrthographicCamera, type PerspectiveCamera, Vector3 } from 'three';

import { perspectivePose } from '../../application/studio-geometry';
import type { StudioPlanRotation } from '../../application/studio-plan-gizmo';
import type { StudioRoom } from '../../models/studio.domain';

export const TOP_VIEW_HEIGHT_M = 20;

export type StudioPlanViewCameras = {
  perspective: PerspectiveCamera;
  top: OrthographicCamera;
  /** Where each camera looks; the controls orbit and pan around it. */
  targets: { perspective: Vector3; top: Vector3 };
};

/**
 * The start view of both cameras: the perspective from the front left (perspectivePose), the top
 * view over the room centre at zoom 1. The caller updates the frustum (it depends on the canvas size).
 */
export function placeStartViews(cameras: StudioPlanViewCameras, room: StudioRoom): void {
  const { perspective, top, targets } = cameras;
  const pose = perspectivePose(room);
  perspective.position.set(pose.position.x, pose.position.y, pose.position.z);
  targets.perspective.set(pose.target.x, pose.target.y, pose.target.z);
  perspective.up.set(0, 1, 0);
  perspective.lookAt(targets.perspective);

  const centre = new Vector3(room.width / 2, 0, room.depth / 2);
  targets.top.copy(centre);
  top.position.set(centre.x, TOP_VIEW_HEIGHT_M, centre.z);
  top.up.set(0, 0, -1);
  top.zoom = 1;
  top.lookAt(centre);
}

/** The world rotation of a view camera as plain numbers. The cameras have no parent. */
export const rotationOf = (camera: Camera): StudioPlanRotation => {
  const { x, y, z, w } = camera.quaternion;
  return { x, y, z, w };
};
