import { BufferGeometry, Object3D, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { toStudioPlanModel } from '../../application/studio-plan-model';
import type { VirtualStudio } from '../../models/studio.domain';
import { yawFromRotationDeg } from './studio-plan-objects';
import { createPlanScene } from './studio-plan-scene';

const colors = { surface: 0x050004, line: 0x2a2a2a, onSurface: 0xffffff, onSurfaceDim: 0x8a8a8a, accent: 0x22ff86 };
const camera = (id: string, x: number) => ({
  id,
  name: id,
  sourceId: `src-${id}`,
  position: { x, z: 3 },
  height: 1.4,
  rotationDeg: 270,
  fovDeg: 60,
  shot: 'medium' as const,
  priority: 3 as const,
  target: { mode: 'auto' as const, personIds: [] },
});

const studio = (cameras = [camera('a', 1), camera('b', 4)]): VirtualStudio => ({
  room: { width: 6, depth: 4 },
  cameras,
  people: [{ id: 'p', name: 'Anna', position: { x: 2, z: 2 }, rotationDeg: 90 }],
  microphones: [],
});

const options = { showGrid: true, showCones: true };
const newLabel = (text = '') => {
  const label = new Object3D();
  label.userData.label = text;
  return label;
};

const build = () => createPlanScene(colors, newLabel);
const withRef = (root: Object3D, kind: string) =>
  root.children.filter((child) => child.userData.studioRef?.kind === kind);

afterEach(() => vi.restoreAllMocks());

describe('createPlanScene', () => {
  it('makes one object for each camera', () => {
    const scene = build();
    scene.sync(toStudioPlanModel(studio(), null, options));
    expect(withRef(scene.root, 'camera')).toHaveLength(2);
  });

  it('builds every object again in new colours', () => {
    const makeLabel = vi.fn(newLabel);
    const scene = createPlanScene(colors, makeLabel);
    const model = toStudioPlanModel(studio(), null, options);
    scene.sync(model);
    const before = [...scene.root.children];
    const labels = makeLabel.mock.calls.length;
    scene.setColors({ ...colors, surface: 0xf7f5f6, onSurface: 0x050004 });
    scene.sync(model);
    expect(scene.root.children).toHaveLength(before.length);
    expect(scene.root.children.some((child) => before.includes(child))).toBe(false);
    expect(makeLabel.mock.calls.length).toBe(labels * 2);
  });

  it('stands each label just above the top of its item', () => {
    const scene = build();
    scene.sync(toStudioPlanModel(studio(), null, options));
    const labelOf = (kind: string) =>
      withRef(scene.root, kind)[0]!.children.find(
        (child) => typeof child.userData.label === 'string' && child.userData.label !== '',
      );
    expect(labelOf('camera')!.position.y).toBeCloseTo(1.56, 5);
    expect(labelOf('person')!.position.y).toBeCloseTo(1.54, 5);
  });

  it('keeps the same objects when nothing changed', () => {
    const scene = build();
    scene.sync(toStudioPlanModel(studio(), null, options));
    const before = withRef(scene.root, 'camera');
    scene.sync(toStudioPlanModel(studio(), null, options));
    const after = withRef(scene.root, 'camera');
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
  });

  it('rebuilds only the camera that moved', () => {
    const scene = build();
    scene.sync(toStudioPlanModel(studio(), null, options));
    const byId = (id: string) => withRef(scene.root, 'camera').find((child) => child.userData.studioRef.id === id);
    const [a, b] = [byId('a'), byId('b')];
    scene.sync(toStudioPlanModel(studio([camera('a', 1.5), camera('b', 4)]), null, options));
    expect(byId('a')).not.toBe(a);
    expect(byId('b')).toBe(b);
  });

  it('frees the geometry of a removed camera', () => {
    const scene = build();
    scene.sync(toStudioPlanModel(studio(), null, options));
    const spy = vi.spyOn(BufferGeometry.prototype, 'dispose');
    scene.sync(toStudioPlanModel(studio([camera('a', 1)]), null, options));
    expect(spy).toHaveBeenCalled();
    expect(withRef(scene.root, 'camera')).toHaveLength(1);
  });

  it('draws no cones when they are off', () => {
    const scene = build();
    scene.sync(toStudioPlanModel(studio(), null, { showGrid: true, showCones: false }));
    expect(scene.root.children.filter((child) => child.userData.studioCone)).toHaveLength(0);
    scene.sync(toStudioPlanModel(studio(), null, options));
    expect(scene.root.children.filter((child) => child.userData.studioCone)).toHaveLength(2);
  });

  it('frees every geometry on dispose', () => {
    const scene = build();
    scene.sync(toStudioPlanModel(studio(), { kind: 'camera', id: 'a' }, options));
    const geometries = new Set<BufferGeometry>();
    scene.root.traverse((object) => {
      const geometry = (object as Object3D & { geometry?: BufferGeometry }).geometry;
      if (geometry) {
        geometries.add(geometry);
      }
    });
    const spy = vi.spyOn(BufferGeometry.prototype, 'dispose');
    scene.dispose();
    expect(geometries.size).toBeGreaterThan(0);
    expect(spy).toHaveBeenCalledTimes(geometries.size);
  });

  it('turns 0 degrees toward +x and 90 toward +z', () => {
    const at = (deg: number) => {
      const object = new Object3D();
      object.rotation.y = yawFromRotationDeg(deg);
      return new Vector3(1, 0, 0).applyEuler(object.rotation);
    };
    expect(at(0).x).toBeCloseTo(1, 6);
    expect(at(90).z).toBeCloseTo(1, 6);
    expect(at(90).x).toBeCloseTo(0, 6);
  });

  it('removes the CSS element of a label when its object is rebuilt or the scene is freed', () => {
    const removed = vi.fn();
    const scene = createPlanScene(colors, () => {
      const label = new Object3D();
      (label as Object3D & { element: { remove: () => void } }).element = { remove: removed };
      return label;
    });
    scene.sync(toStudioPlanModel(studio(), null, options));
    expect(removed).not.toHaveBeenCalled();
    scene.sync(toStudioPlanModel(studio(), { kind: 'camera', id: 'a' }, options));
    expect(removed).toHaveBeenCalledTimes(1);
    removed.mockClear();
    scene.dispose();
    // two cameras and one person
    expect(removed).toHaveBeenCalledTimes(3);
  });
});
