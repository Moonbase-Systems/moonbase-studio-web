import { type Camera, type Mesh, type Object3D, type Raycaster, Vector2 } from 'three';

import type { StudioRef } from './studio-plan-objects';

export type StudioPick = { kind: 'handle'; cameraId: string } | { kind: 'item'; ref: StudioRef } | null;

/** What lies under a point of the view. Only solids are hit: lines and labels are not. */
export const pickAt = (
  raycaster: Raycaster,
  camera: Camera,
  ndc: { x: number; y: number },
  root: Object3D,
): StudioPick => {
  root.updateMatrixWorld(true);
  raycaster.setFromCamera(new Vector2(ndc.x, ndc.y), camera);
  const hit = raycaster.intersectObject(root, true).find((entry) => (entry.object as Mesh).isMesh);
  for (let object: Object3D | null = hit?.object ?? null; object; object = object.parent) {
    const handle = object.userData.studioHandle as { cameraId: string } | undefined;
    if (handle) {
      return { kind: 'handle', cameraId: handle.cameraId };
    }
    const ref = object.userData.studioRef as StudioRef | undefined;
    if (ref) {
      return { kind: 'item', ref };
    }
  }
  return null;
};
