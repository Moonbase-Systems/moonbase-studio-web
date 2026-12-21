import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { perspectivePose } from '../../application/studio-geometry';
import { studioPlanGizmoAxes } from '../../application/studio-plan-gizmo';
import { placeStartViews, rotationOf, type StudioPlanViewCameras } from './studio-plan-camera';

const room = { width: 6, depth: 4 };

describe('placeStartViews', () => {
  it('brings both cameras and both targets back from far away', () => {
    const perspective = new PerspectiveCamera(40, 1, 0.1, 200);
    const top = new OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
    const targets = { perspective: new Vector3(80, 0, 80), top: new Vector3(90, 0, -70) };
    perspective.position.set(500, 300, -400);
    perspective.lookAt(80, 0, 80);
    top.position.set(90, 20, -70);
    top.zoom = 7;

    placeStartViews({ perspective, top, targets }, room);

    const pose = perspectivePose(room);
    expect(perspective.position.toArray()).toEqual([pose.position.x, pose.position.y, pose.position.z]);
    expect(targets.perspective.toArray()).toEqual([pose.target.x, pose.target.y, pose.target.z]);
    expect(perspective.up.toArray()).toEqual([0, 1, 0]);
    expect(top.position.toArray()).toEqual([3, 20, 2]);
    expect(top.up.toArray()).toEqual([0, 0, -1]);
    expect(top.zoom).toBe(1);
    expect(targets.top.toArray()).toEqual([3, 0, 2]);
  });
});

const startCameras = (): StudioPlanViewCameras => {
  const cameras = {
    perspective: new PerspectiveCamera(40, 1, 0.1, 200),
    top: new OrthographicCamera(-5, 5, 5, -5, 0.1, 100),
    targets: { perspective: new Vector3(), top: new Vector3() },
  };
  placeStartViews(cameras, room);
  return cameras;
};

describe('rotationOf', () => {
  it('returns a plain object with four numbers', () => {
    const rotation = rotationOf(startCameras().perspective);
    expect(Object.getPrototypeOf(rotation)).toBe(Object.prototype);
    expect(Object.keys(rotation).sort()).toEqual(['w', 'x', 'y', 'z']);
    expect(Object.values(rotation).every((value) => typeof value === 'number')).toBe(true);
  });

  it('gives the start views of the gizmo', () => {
    const { perspective, top } = startCameras();
    const near = (axes: ReturnType<typeof studioPlanGizmoAxes>, id: string) => axes.find((axis) => axis.id === id)!;
    const persp = studioPlanGizmoAxes(rotationOf(perspective));
    expect(near(persp, 'x').end.x).toBeCloseTo(56.58, 1);
    expect(near(persp, 'y').end.y).toBeCloseTo(15.81, 1);
    expect(near(persp, 'z').depth).toBeCloseTo(0.7212, 3);
    const above = studioPlanGizmoAxes(rotationOf(top));
    expect(near(above, 'y').depth).toBeCloseTo(1, 3);
    expect(near(above, 'z').end.y).toBeCloseTo(60, 1);
    expect(near(above, 'x').end.x).toBeCloseTo(60, 1);
  });
});

describe('the gizmo against Three.js', () => {
  const poses: [string, [number, number, number], [number, number, number]][] = [
    ['start', [room.width / 2 - 5.04, 6.3, room.depth / 2 + 8.4], [room.width / 2, 0, room.depth / 2]],
    ['looking along the room', [-4, 1, 3], [1, 0, 0]],
    ['from behind and above', [2, 6, -5], [3, 0, 2]],
  ];
  it.each(poses)('matches applyQuaternion (%s)', (_name, position, target) => {
    const camera = new PerspectiveCamera(40, 1, 0.1, 200);
    camera.position.set(...position);
    camera.lookAt(...target);
    const inverse = camera.quaternion.clone().invert();
    const unit = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };
    for (const axis of studioPlanGizmoAxes(rotationOf(camera))) {
      const v = unit[axis.id].clone().applyQuaternion(inverse);
      expect(axis.end.x).toBeCloseTo(36 + 24 * v.x, 6);
      expect(axis.end.y).toBeCloseTo(36 - 24 * v.y, 6);
      expect(axis.depth).toBeCloseTo(v.z, 6);
    }
  });
});
