import { describe, expect, it } from 'vitest';

import type { SceneElement } from '../models/scene-element.domain';
import type { StudioCamera, VirtualStudio } from '../models/studio.domain';
import {
  cameraSourceChoices,
  cameraTargetSummary,
  channelChoices,
  directorSceneRows,
  newCameraDraft,
  newMicrophoneDraft,
  newPersonDraft,
  roundMeters,
  scenesUsingCamera,
} from './studio-plan-view';

const camera = (id: string, sourceId: string, personIds: string[] = []): StudioCamera => ({
  id,
  name: id,
  sourceId,
  position: { x: 1, z: 1 },
  height: 1.4,
  rotationDeg: 0,
  fovDeg: 60,
  shot: 'close',
  priority: 3,
  target: { mode: 'auto', personIds },
});

const studio = (overrides: Partial<VirtualStudio> = {}): VirtualStudio => ({
  room: { width: 6, depth: 4 },
  cameras: [],
  people: [
    { id: 'anna', name: 'Anna', position: { x: 1, z: 1 }, rotationDeg: 0 },
    { id: 'marek', name: 'Marek', position: { x: 2, z: 1 }, rotationDeg: 0 },
  ],
  microphones: [],
  ...overrides,
});

const element = (sourceId: string, visibility = true, type = 'camera') =>
  ({ id: `el-${sourceId}`, sourceId, visibility, type }) as unknown as SceneElement;

const sources = (...ids: string[]) => ids.map((id) => ({ id, name: `Src ${id}`, type: 'camera' })) as never;

describe('roundMeters', () => {
  it('rounds to a centimetre and never returns -0', () => {
    expect(roundMeters(4.8999)).toBe(4.9);
    expect(Object.is(roundMeters(-0.004), 0)).toBe(true);
  });
});

describe('drafts', () => {
  it('puts a camera at the back of the default room', () => {
    const draft = newCameraDraft(null, { sources: sources('a') }, 'Kamera 1');
    expect(draft?.position).toEqual({ x: 3, z: 3.5 });
    expect(draft?.sourceId).toBe('a');
  });

  it('takes a free camera source', () => {
    const draft = newCameraDraft(studio({ cameras: [camera('c1', 'a')] }), { sources: sources('a', 'b') }, 'K');
    expect(draft?.sourceId).toBe('b');
  });

  it('has no draft when every camera source is taken or there is none', () => {
    expect(newCameraDraft(studio({ cameras: [camera('c1', 'a')] }), { sources: sources('a') }, 'K')).toBeNull();
    expect(newCameraDraft(null, { sources: [] }, 'K')).toBeNull();
  });

  it('places a person in the middle', () => {
    expect(newPersonDraft(null, 'Osoba 1').position).toEqual({ x: 3, z: 2 });
  });

  it('prefers a channel without a microphone and needs at least one channel', () => {
    const project = { audioMixer: { channels: [{ id: 'ch1' }, { id: 'ch2' }] } } as never;
    const withMic = studio({
      microphones: [{ id: 'm', name: 'M', channelId: 'ch1', personId: null, position: { x: 0, z: 0 } }],
    });
    expect(newMicrophoneDraft(withMic, project, 'M2')?.channelId).toBe('ch2');
    expect(newMicrophoneDraft(null, { audioMixer: { channels: [] } } as never, 'M')).toBeNull();
  });
});

describe('cameraTargetSummary', () => {
  it('describes who a camera looks at', () => {
    const s = studio();
    expect(cameraTargetSummary(s, camera('c', 'a', []))).toEqual({ kind: 'nobody', names: [] });
    expect(cameraTargetSummary(s, camera('c', 'a', ['anna', 'marek'])).kind).toBe('everyone');
    expect(cameraTargetSummary(s, camera('c', 'a', ['anna']))).toEqual({ kind: 'people', names: ['Anna'] });
    expect(cameraTargetSummary(s, camera('c', 'a', ['anna', 'gone']))).toEqual({ kind: 'people', names: ['Anna'] });
  });
});

describe('directorSceneRows', () => {
  const project = (hidden = false) =>
    ({
      scenes: [
        { id: 's1', name: 'Anna', settings: { director: { enabled: true } }, elements: [element('src-1', !hidden)] },
        { id: 's2', name: 'Przerwa', settings: {}, elements: [element('x', true, 'text')] },
      ],
      studio: studio({ cameras: [camera('c1', 'src-1', ['anna'])] }),
    }) as never;

  it('lists who each scene shows', () => {
    const rows = directorSceneRows(project());
    expect(rows[0]).toMatchObject({ enabled: true, hasCameras: true, people: { kind: 'people', names: ['Anna'] } });
    expect(rows[1]).toMatchObject({ enabled: false, hasCameras: false });
  });

  it('ignores a hidden camera layer', () => {
    expect(directorSceneRows(project(true))[0]!.hasCameras).toBe(false);
  });

  it('finds scenes using a camera in project order', () => {
    const p = project();
    expect(scenesUsingCamera(p, camera('c1', 'src-1')).map((scene) => scene.id)).toEqual(['s1']);
  });
});

describe('choices', () => {
  it('disables sources of other cameras and flags a missing source', () => {
    const p = {
      sources: sources('a', 'b'),
      studio: studio({ cameras: [camera('c1', 'a'), camera('c2', 'gone')] }),
    } as never;
    expect(cameraSourceChoices(p, 'c2')).toEqual([
      { value: 'a', label: 'Src a', disabled: true },
      { value: 'b', label: 'Src b', disabled: undefined },
      { value: 'gone', label: '', disabled: true, missing: true },
    ]);
  });

  it('flags a missing channel', () => {
    const p = { audioMixer: { channels: [{ id: 'ch1', name: 'Host' }] } } as never;
    expect(channelChoices(p, 'old')).toEqual([
      { value: 'ch1', label: 'Host' },
      { value: 'old', label: '', disabled: true, missing: true },
    ]);
  });
});
