import { describe, expect, it } from 'vitest';

import type { StudioCamera, StudioPerson, VirtualStudio } from '../models/studio.domain';
import {
  angleBetweenDeg,
  clampToRoom,
  coneFloorTriangle,
  floorPointFromRay,
  headingDeg,
  isInCone,
  normalizeDeg,
  peopleInView,
  perspectivePose,
  rayExitDistance,
  refreshAutoTargets,
  snapDeg,
  topViewFrustum,
} from './studio-geometry';

const room = { width: 6, depth: 4 };
const cone = (x: number, z: number, rotationDeg: number, fovDeg: number) => ({
  position: { x, z },
  rotationDeg,
  fovDeg,
});

const anna: StudioPerson = { id: 'anna', name: 'Anna', position: { x: 1.6, z: 2 }, rotationDeg: 90 };
const marek: StudioPerson = { id: 'marek', name: 'Marek', position: { x: 4.4, z: 2 }, rotationDeg: 270 };
const camera = (id: string, c: ReturnType<typeof cone>, target: StudioCamera['target']): StudioCamera => ({
  id,
  name: id,
  sourceId: `src-${id}`,
  ...c,
  height: 1.4,
  shot: 'close',
  priority: 3,
  target,
});

describe('angles', () => {
  it('normalizes into [0, 360)', () => {
    expect([0, 360, -90, 725, Number.NaN].map(normalizeDeg)).toEqual([0, 0, 270, 5, 0]);
  });

  it('measures the heading with 0 toward +x and 90 toward +z', () => {
    const origin = { x: 0, z: 0 };
    expect([
      headingDeg(origin, { x: 1, z: 0 }),
      headingDeg(origin, { x: 0, z: 1 }),
      headingDeg(origin, { x: -1, z: 0 }),
      headingDeg(origin, { x: 0, z: -1 }),
    ]).toEqual([0, 90, 180, 270]);
    expect(headingDeg({ x: 4.9, z: 3.6 }, { x: 1.6, z: 2 })).toBeCloseTo(205.87, 1);
  });

  it('takes the shortest difference', () => {
    expect(angleBetweenDeg(350, 10)).toBe(20);
    expect(angleBetweenDeg(10, 350)).toBe(20);
    expect(angleBetweenDeg(0, 180)).toBe(180);
    expect(angleBetweenDeg(90, 90)).toBe(0);
  });

  it('snaps to a step and wraps 360 to 0', () => {
    expect([snapDeg(7, 15), snapDeg(23, 15), snapDeg(353, 15)]).toEqual([0, 30, 0]);
  });
});

describe('isInCone', () => {
  const c = cone(0, 0, 0, 60);

  it('is inside just under half the field of view and outside just over it', () => {
    expect(isInCone(c, { x: 2, z: 1.15 })).toBe(true);
    expect(isInCone(c, { x: 2, z: 1.2 })).toBe(false);
  });

  it('is never true behind the camera or too close', () => {
    expect(isInCone(c, { x: -1, z: 0 })).toBe(false);
    expect(isInCone(c, { x: 0, z: 0 })).toBe(false);
    expect(isInCone(c, { x: 0.05, z: 0 })).toBe(false);
  });

  it('includes exactly half of a 180 degree view and no more', () => {
    const wide = cone(0, 0, 0, 180);
    expect(isInCone(wide, { x: 0, z: 1 })).toBe(true);
    expect(isInCone(wide, { x: -0.1, z: 1 })).toBe(false);
  });

  it('works across 0 degrees', () => {
    const c350 = cone(0, 0, 350, 40);
    const at5 = { x: Math.cos((5 * Math.PI) / 180), z: Math.sin((5 * Math.PI) / 180) };
    expect(isInCone(c350, at5)).toBe(true);
  });
});

describe('peopleInView', () => {
  const people = [anna, marek];

  it('sees what the mockup shows', () => {
    expect(peopleInView(cone(4.9, 3.6, 206, 52), people)).toEqual(['anna']);
    expect(peopleInView(cone(0.8, 3.4, 339, 52), people)).toEqual(['marek']);
    expect(peopleInView(cone(3, 3.8, 270, 96), people)).toEqual(['anna', 'marek']);
  });
});

describe('refreshAutoTargets', () => {
  const studio = (cameras: StudioCamera[]): VirtualStudio => ({
    room,
    cameras,
    people: [anna, marek],
    microphones: [],
  });

  it('leaves manual cameras alone', () => {
    const input = studio([camera('c', cone(4.9, 3.6, 206, 52), { mode: 'manual', personIds: ['marek'] })]);
    expect(refreshAutoTargets(input).cameras[0]!.target).toEqual({ mode: 'manual', personIds: ['marek'] });
  });

  it('fills automatic cameras without changing the input', () => {
    const input = studio([camera('c', cone(4.9, 3.6, 206, 52), { mode: 'auto', personIds: [] })]);
    const output = refreshAutoTargets(input);
    expect(output.cameras[0]!.target).toEqual({ mode: 'auto', personIds: ['anna'] });
    expect(input.cameras[0]!.target.personIds).toEqual([]);
  });
});

describe('room geometry', () => {
  it('clamps a point into the room', () => {
    expect(clampToRoom({ x: -1, z: 5 }, room)).toEqual({ x: 0, z: 4 });
    expect(clampToRoom({ x: 3, z: 2 }, room)).toEqual({ x: 3, z: 2 });
  });

  it('measures how far a ray goes before it leaves the room', () => {
    const origin = { x: 3, z: 2 };
    expect([0, 90, 180, 270].map((deg) => rayExitDistance(origin, deg, room))).toEqual([3, 2, 3, 2]);
    expect(rayExitDistance(origin, 45, room)).toBeCloseTo(2.828, 3);
    expect(rayExitDistance({ x: 6, z: 2 }, 0, room)).toBe(0);
    expect(rayExitDistance({ x: 7, z: 2 }, 0, room)).toBeNull();
  });

  it('cuts the floor triangle at the walls', () => {
    const [apex, right, left] = coneFloorTriangle(cone(3, 0, 90, 90), room);
    expect(apex).toEqual({ x: 3, z: 0 });
    expect(right.x).toBeCloseTo(6, 6);
    expect(right.z).toBeCloseTo(3, 6);
    expect(left.x).toBeCloseTo(0, 6);
    expect(left.z).toBeCloseTo(3, 6);
  });

  it('uses the longer room side when the camera stands outside', () => {
    const [, right] = coneFloorTriangle(cone(10, 2, 0, 20), room);
    expect(Math.hypot(right.x - 10, right.z - 2)).toBeCloseTo(6, 6);
  });
});

describe('floorPointFromRay', () => {
  it('finds where a ray meets the floor', () => {
    expect(floorPointFromRay({ x: 0, y: 5, z: 0 }, { x: 0, y: -1, z: 0 })).toEqual({ x: 0, z: 0 });
    expect(floorPointFromRay({ x: 0, y: 2, z: 0 }, { x: 1, y: -1, z: 0 })).toEqual({ x: 2, z: 0 });
    expect(floorPointFromRay({ x: 0, y: 2, z: 0 }, { x: 1, y: 0, z: 0 })).toBeNull();
  });
});

describe('views', () => {
  it('fits the room and its margin into the top view', () => {
    expect(topViewFrustum(room, 2, 0.5)).toEqual({ left: -5, right: 5, top: 2.5, bottom: -2.5 });
    expect(topViewFrustum(room, 1, 0.5)).toEqual({ left: -3.5, right: 3.5, top: 3.5, bottom: -3.5 });
  });

  it('starts the perspective view in front of the room, looking at its centre', () => {
    const pose = perspectivePose(room);
    expect(pose.target).toEqual({ x: 3, y: 0, z: 2 });
    // Offsets (-0.6, 0.75, 1.0) times the room size 6, seen from 1.4 times as far.
    expect(pose.position.x).toBeCloseTo(3 - 0.6 * 6 * 1.4, 6);
    expect(pose.position.y).toBeCloseTo(0.75 * 6 * 1.4, 6);
    expect(pose.position.z).toBeCloseTo(2 + 6 * 1.4, 6);
  });
});
