import { describe, expect, it } from 'vitest';

import { createDefaultElementCrop } from './common.domain';
import type { SceneElement } from './scene-element.domain';
import {
  DEFAULT_DIRECTOR_SETTINGS,
  directorSettingsOf,
  sceneDirectorEnabled,
  scenePeople,
  type StudioPerson,
  type VirtualStudio,
} from './studio.domain';

const person = (id: string): StudioPerson => ({ id, name: id, position: { x: 1, z: 1 }, rotationDeg: 0 });

const camera = (id: string, sourceId: string, personIds: string[]) => ({
  id,
  name: id,
  sourceId,
  position: { x: 3, z: 0.3 },
  height: 1.5,
  rotationDeg: 90,
  fovDeg: 70,
  shot: 'wide' as const,
  priority: 3 as const,
  target: { mode: 'manual' as const, personIds },
});

const element = (sourceId: string, visibility = true) =>
  ({
    id: `el-${sourceId}`,
    type: 'camera',
    sourceId,
    visibility,
    crop: createDefaultElementCrop(),
  }) as unknown as SceneElement;

const studio = (cameras: VirtualStudio['cameras']): VirtualStudio => ({
  room: { width: 6, depth: 4 },
  cameras,
  people: [person('a'), person('b'), person('c')],
  microphones: [],
});

const names = (people: StudioPerson[]) => people.map((item) => item.id);

describe('scenePeople', () => {
  it('is empty without a studio', () => {
    expect(scenePeople({ scenes: [{ id: 's', elements: [element('src')] }] }, 's')).toEqual([]);
  });

  it('follows studio.people order, not personIds order', () => {
    const project = {
      studio: studio([camera('c1', 'src', ['c', 'a'])]),
      scenes: [{ id: 's', elements: [element('src')] }],
    };
    expect(names(scenePeople(project, 's'))).toEqual(['a', 'c']);
  });

  it('is empty when the element is hidden', () => {
    const project = {
      studio: studio([camera('c1', 'src', ['a'])]),
      scenes: [{ id: 's', elements: [element('src', false)] }],
    };
    expect(scenePeople(project, 's')).toEqual([]);
  });

  it('skips a person id that is not on the list', () => {
    const project = {
      studio: studio([camera('c1', 'src', ['nobody', 'b'])]),
      scenes: [{ id: 's', elements: [element('src')] }],
    };
    expect(names(scenePeople(project, 's'))).toEqual(['b']);
  });

  it('counts each person once across overlapping cameras', () => {
    const project = {
      studio: studio([camera('c1', 'src1', ['a', 'b']), camera('c2', 'src2', ['b', 'c'])]),
      scenes: [{ id: 's', elements: [element('src1'), element('src2')] }],
    };
    expect(names(scenePeople(project, 's'))).toEqual(['a', 'b', 'c']);
  });
});

describe('director settings helpers', () => {
  it('falls back to the defaults without sharing the constant', () => {
    const settings = directorSettingsOf({ settings: {} });
    expect(settings).toEqual(DEFAULT_DIRECTOR_SETTINGS);
    settings.analyses.x = { enabled: true, weight: 1 };
    expect(DEFAULT_DIRECTOR_SETTINGS.analyses).toEqual({});
  });

  it('treats a scene without the field as not available', () => {
    expect(sceneDirectorEnabled({ settings: {} })).toBe(false);
    expect(sceneDirectorEnabled({ settings: { director: { enabled: true } } })).toBe(true);
  });
});
