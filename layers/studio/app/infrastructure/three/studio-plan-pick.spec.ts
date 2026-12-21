import { Object3D, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { perspectivePose } from '../../application/studio-geometry';
import { toStudioPlanModel } from '../../application/studio-plan-model';
import type { VirtualStudio } from '../../models/studio.domain';
import { pickAt } from './studio-plan-pick';
import { createPlanScene } from './studio-plan-scene';

const colors = { surface: 0x050004, line: 0x2a2a2a, onSurface: 0xffffff, onSurfaceDim: 0x8a8a8a, accent: 0x22ff86 };

const studio: VirtualStudio = {
  room: { width: 6, depth: 4 },
  cameras: [
    {
      id: 'cam',
      name: 'K',
      sourceId: 's',
      position: { x: 3, z: 2 },
      height: 1.4,
      rotationDeg: 270,
      fovDeg: 60,
      shot: 'medium',
      priority: 3,
      target: { mode: 'auto', personIds: [] },
    },
  ],
  people: [],
  microphones: [],
};

const viewer = () => {
  const pose = perspectivePose(studio.room);
  const camera = new PerspectiveCamera(40, 1.6);
  camera.position.set(pose.position.x, pose.position.y, pose.position.z);
  camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
  camera.updateMatrixWorld();
  return camera;
};

describe('pickAt', () => {
  const scene = createPlanScene(colors, () => new Object3D());
  scene.sync(toStudioPlanModel(studio, null, { showGrid: true, showCones: true }));

  it('finds the camera body under a point', () => {
    const camera = viewer();
    const ndc = new Vector3(3, 1.4, 2).project(camera);
    expect(pickAt(new Raycaster(), camera, ndc, scene.root)).toEqual({
      kind: 'item',
      ref: { kind: 'camera', id: 'cam' },
    });
  });

  it('finds nothing on an empty spot', () => {
    expect(pickAt(new Raycaster(), viewer(), { x: 0.99, y: 0.99 }, scene.root)).toBeNull();
  });

  it('finds the rotation handle of the selected camera', () => {
    const selected = createPlanScene(colors, () => new Object3D());
    selected.sync(toStudioPlanModel(studio, { kind: 'camera', id: 'cam' }, { showGrid: false, showCones: false }));
    const camera = viewer();
    // 270 degrees looks toward -z, so the handle stands 0.8 m before the camera at z = 1.2.
    const ndc = new Vector3(3, 0.06, 1.2).project(camera);
    expect(pickAt(new Raycaster(), camera, ndc, selected.root)).toEqual({ kind: 'handle', cameraId: 'cam' });
  });
});
