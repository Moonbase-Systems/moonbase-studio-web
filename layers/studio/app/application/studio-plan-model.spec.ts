import { describe, expect, it } from 'vitest';

import { DEFAULT_STUDIO_ROOM, type VirtualStudio } from '../models/studio.domain';
import { coneFloorTriangle } from './studio-geometry';
import { gridSegments, toStudioPlanModel } from './studio-plan-model';

const studio: VirtualStudio = {
  room: { width: 6, depth: 4 },
  cameras: [
    {
      id: 'c1',
      name: 'K1',
      sourceId: 's1',
      position: { x: 4.9, z: 3.6 },
      height: 1.4,
      rotationDeg: 206,
      fovDeg: 52,
      shot: 'close',
      priority: 4,
      target: { mode: 'auto', personIds: [] },
    },
    {
      id: 'c2',
      name: 'K2',
      sourceId: 's2',
      position: { x: 0.8, z: 3.4 },
      height: 1.4,
      rotationDeg: 339,
      fovDeg: 52,
      shot: 'close',
      priority: 3,
      target: { mode: 'auto', personIds: [] },
    },
  ],
  people: [{ id: 'p1', name: 'Anna', position: { x: 1.6, z: 2 }, rotationDeg: 90 }],
  microphones: [{ id: 'm1', name: 'M1', channelId: 'ch', personId: 'p1', position: { x: 2.4, z: 2 } }],
};
const options = { showGrid: true, showCones: true };

describe('toStudioPlanModel', () => {
  it('shows the default room and nothing else without a studio', () => {
    const model = toStudioPlanModel(null, null, options);
    expect(model.room).toEqual(DEFAULT_STUDIO_ROOM);
    expect(model.items).toEqual([]);
  });

  it('marks only the selected item', () => {
    const model = toStudioPlanModel(studio, { kind: 'camera', id: 'c1' }, options);
    expect(model.items.filter((item) => item.selected).map((item) => item.id)).toEqual(['c1']);
    expect(model.items.map((item) => item.kind)).toEqual(['camera', 'camera', 'person', 'microphone']);
  });

  it('gives each camera its floor cone', () => {
    const model = toStudioPlanModel(studio, null, options);
    const first = model.items[0]!;
    expect(first.kind === 'camera' && first.cone).toEqual(coneFloorTriangle(studio.cameras[0]!, studio.room));
  });

  it('passes the view options on', () => {
    expect(toStudioPlanModel(studio, null, { showGrid: false, showCones: false })).toMatchObject({
      showGrid: false,
      showCones: false,
    });
  });
});

describe('gridSegments', () => {
  it('draws the inner lines of a 6 x 4 room at 1 m', () => {
    const segments = gridSegments({ width: 6, depth: 4 });
    const vertical = segments.filter(([a, b]) => a.x === b.x);
    const horizontal = segments.filter(([a, b]) => a.z === b.z);
    expect(vertical.map(([a]) => a.x)).toEqual([1, 2, 3, 4, 5]);
    expect(horizontal.map(([a]) => a.z)).toEqual([1, 2, 3]);
  });
});
