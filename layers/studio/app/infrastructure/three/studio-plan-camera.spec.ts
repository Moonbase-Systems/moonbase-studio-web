import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { perspectivePose } from '../../application/studio-geometry';
import { placeStartViews } from './studio-plan-camera';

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
