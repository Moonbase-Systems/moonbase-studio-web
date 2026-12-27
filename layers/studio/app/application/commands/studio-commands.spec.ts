import { describe, expect, it } from 'vitest';

import { parseProjectFile, serializeProjectFile } from '../../serialization/project-file';
import {
  createInitializedSession,
  createSessionWithProject,
  createTestContext,
} from '../../test-utils/studio-session-fixtures';
import { createEmptyStudioSession } from '../session';
import { createStudioService } from '../studio.service';
import { addAudioChannel } from './mixer-commands';
import { addSource, removeSource } from './source-commands';
import {
  addStudioCamera,
  addStudioMicrophone,
  addStudioPerson,
  removeStudioCamera,
  removeStudioMicrophone,
  removeStudioPerson,
  setDirectorPlugin,
  setDirectorValue,
  setSceneDirectorEnabled,
  updateStudioCamera,
  updateStudioMicrophone,
  updateStudioPerson,
  updateStudioRoom,
} from './studio-commands';

const ids = () => Array.from({ length: 40 }, (_, index) => `id-${index}`);

const setup = () => {
  const { session, ctx } = createSessionWithProject(ids());
  const camera = addSource(session, { type: 'camera', name: 'Cam', deviceId: 'camera-1' }, ctx);
  const text = camera.ok ? addSource(camera.value, { type: 'text', name: 'Title', content: 'x' }, ctx) : camera;
  if (!camera.ok || !text.ok) {
    throw new Error('fixture');
  }
  const channel = addAudioChannel(text.value, { name: 'Host mic' }, ctx);
  if (!channel.ok) {
    throw new Error('fixture');
  }
  const project = channel.value.project!;
  return {
    session: channel.value,
    ctx,
    cameraSourceId: project.sources[0]!.id,
    textSourceId: project.sources[1]!.id,
    channelId: project.audioMixer.channels[0]!.id,
  };
};

const cameraDraft = (sourceId: string) => ({
  name: 'Wide',
  sourceId,
  position: { x: 3, z: 0.3 },
  height: 1.5,
  rotationDeg: 90,
  fovDeg: 70,
  shot: 'wide' as const,
  priority: 3 as const,
  target: { mode: 'auto' as const, personIds: [] },
});

describe('studio commands', () => {
  it('adds a camera to a project without a studio', () => {
    const { session, ctx, cameraSourceId } = setup();
    expect(session.project!.studio).toBeUndefined();
    const result = addStudioCamera(session, cameraDraft(cameraSourceId), ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const studio = result.value.project!.studio!;
    expect(studio.room).toEqual({ width: 6, depth: 4 });
    expect(studio.cameras).toHaveLength(1);
    expect(studio.cameras[0]!.id).toMatch(/^id-/);
  });

  it('rejects a camera on a source that is not a camera', () => {
    const { session, ctx, textSourceId } = setup();
    const result = addStudioCamera(session, cameraDraft(textSourceId), ctx);
    expect(result).toMatchObject({ ok: false, error: { kind: 'invalid-argument' } });
    expect(session.project!.studio).toBeUndefined();
  });

  it('rejects a camera on a missing source', () => {
    const { session, ctx } = setup();
    expect(addStudioCamera(session, cameraDraft('gone'), ctx)).toMatchObject({
      ok: false,
      error: { kind: 'source-not-found' },
    });
  });

  it('rejects a second camera on the same source', () => {
    const { session, ctx, cameraSourceId } = setup();
    const first = addStudioCamera(session, cameraDraft(cameraSourceId), ctx);
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }
    const second = addStudioCamera(first.value, cameraDraft(cameraSourceId), ctx);
    expect(second).toMatchObject({ ok: false, error: { kind: 'invalid-argument' } });
    expect(first.value.project!.studio!.cameras).toHaveLength(1);
  });

  it('rejects a microphone on a missing channel', () => {
    const { session, ctx } = setup();
    const result = addStudioMicrophone(
      session,
      { name: 'Mic', channelId: 'gone', personId: null, position: { x: 1, z: 1 } },
      ctx,
    );
    expect(result).toMatchObject({ ok: false, error: { kind: 'channel-not-found' } });
  });

  it('removing a person clears the references to it', () => {
    const { session, ctx, cameraSourceId, channelId } = setup();
    const person = addStudioPerson(session, { name: 'Host', position: { x: 3, z: 2.5 }, rotationDeg: 270 }, ctx);
    if (!person.ok) {
      throw new Error('fixture');
    }
    const personId = person.value.project!.studio!.people[0]!.id;
    const withCamera = addStudioCamera(
      person.value,
      { ...cameraDraft(cameraSourceId), target: { mode: 'manual', personIds: [personId] } },
      ctx,
    );
    if (!withCamera.ok) {
      throw new Error('fixture');
    }
    const withMic = addStudioMicrophone(
      withCamera.value,
      { name: 'Mic', channelId, personId, position: { x: 3, z: 2.2 } },
      ctx,
    );
    if (!withMic.ok) {
      throw new Error('fixture');
    }
    const removed = removeStudioPerson(withMic.value, personId, ctx);
    expect(removed.ok).toBe(true);
    if (!removed.ok) {
      return;
    }
    const studio = removed.value.project!.studio!;
    expect(studio.people).toEqual([]);
    expect(studio.cameras[0]!.target).toEqual({ mode: 'auto', personIds: [] });
    expect(studio.microphones[0]!.personId).toBeNull();
    expect(removeStudioPerson(removed.value, personId, ctx)).toMatchObject({
      ok: false,
      error: { kind: 'studio-item-not-found' },
    });
  });

  it('removing a source a studio camera uses leaves the camera dangling', () => {
    const { session, ctx, cameraSourceId } = setup();
    const added = addStudioCamera(session, cameraDraft(cameraSourceId), ctx);
    if (!added.ok) {
      throw new Error('fixture');
    }
    const removed = removeSource(added.value, cameraSourceId, ctx);
    expect(removed.ok).toBe(true);
    if (removed.ok) {
      expect(removed.value.project!.studio!.cameras[0]!.sourceId).toBe(cameraSourceId);
    }
  });

  it('turns a scene on for the director, and rejects an unknown scene', () => {
    const { session, ctx } = setup();
    const sceneId = session.project!.scenes[0]!.id;
    const on = setSceneDirectorEnabled(session, sceneId, true, ctx);
    expect(on.ok && on.value.project!.scenes[0]!.settings.director).toEqual({ enabled: true });
    expect(setSceneDirectorEnabled(session, 'gone', true, ctx)).toMatchObject({
      ok: false,
      error: { kind: 'scene-not-found' },
    });
  });

  it('chooses a director plugin and keeps the values of the others', () => {
    const { session, ctx } = setup();
    expect(setDirectorPlugin(session, null, ctx)).toEqual({ ok: true, value: session });
    const stored = setDirectorValue(session, 'a.director', 'minShotMs', 4000, ctx);
    if (!stored.ok) {
      throw new Error('value');
    }
    const chosen = setDirectorPlugin(stored.value, 'b.director', ctx);
    expect(chosen.ok && chosen.value.project!.settings.director).toEqual({
      plugin: 'b.director',
      values: { 'a.director': { minShotMs: 4000 } },
    });
    expect(chosen.ok && chosen.value.isDirty).toBe(true);
  });

  it('stores a value per plugin, removes it with null and skips what changes nothing', () => {
    const { session, ctx } = setup();
    const first = setDirectorValue(session, 'a.director', 'face.enabled', false, ctx);
    if (!first.ok) {
      throw new Error('value');
    }
    expect(first.value.project!.settings.director).toEqual({
      plugin: null,
      values: { 'a.director': { 'face.enabled': false } },
    });
    expect(setDirectorValue(first.value, 'a.director', 'face.enabled', false, ctx)).toEqual(first);
    expect(setDirectorValue(first.value, 'a.director', 'gone', null, ctx)).toEqual(first);
    const reset = setDirectorValue(first.value, 'a.director', 'face.enabled', null, ctx);
    expect(reset.ok && reset.value.project!.settings.director?.values).toEqual({ 'a.director': {} });
  });

  it('survives a save and a load', () => {
    const { session, ctx, cameraSourceId } = setup();
    const added = addStudioCamera(session, cameraDraft(cameraSourceId), ctx);
    const settings = added.ok ? setDirectorValue(added.value, 'a.director', 'switchMargin', 0.3, ctx) : added;
    if (!settings.ok) {
      throw new Error('fixture');
    }
    const project = settings.value.project!;
    const parsed = parseProjectFile(serializeProjectFile(project));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.project.studio).toEqual(project.studio);
      expect(parsed.project.settings.director).toEqual(project.settings.director);
    }
  });
});

describe('studio commands: edit and remove', () => {
  const personDraft = { name: 'Host', position: { x: 3, z: 2.5 }, rotationDeg: 270 };

  const full = () => {
    const base = setup();
    const { ctx, cameraSourceId, channelId } = base;
    const person = addStudioPerson(base.session, personDraft, ctx);
    const camera = person.ok ? addStudioCamera(person.value, cameraDraft(cameraSourceId), ctx) : person;
    const mic = camera.ok
      ? addStudioMicrophone(camera.value, { name: 'Mic', channelId, personId: null, position: { x: 1, z: 1 } }, ctx)
      : camera;
    if (!mic.ok) {
      throw new Error('fixture');
    }
    const studio = mic.value.project!.studio!;
    return {
      ...base,
      session: mic.value,
      personId: studio.people[0]!.id,
      cameraId: studio.cameras[0]!.id,
      micId: studio.microphones[0]!.id,
    };
  };

  it('changes the room and rejects a room of no size', () => {
    const { session, ctx } = setup();
    const result = updateStudioRoom(session, { width: 8 }, ctx);
    expect(result.ok && result.value.project!.studio!.room).toEqual({ width: 8, depth: 4 });
    expect(updateStudioRoom(session, { width: 0 }, ctx)).toMatchObject({
      ok: false,
      error: { kind: 'invalid-argument' },
    });
    expect(session.project!.studio).toBeUndefined();
  });

  it('updates a camera with a copy of the target, and rejects bad input', () => {
    const { session, ctx, cameraId, textSourceId } = full();
    const target = { mode: 'manual' as const, personIds: [] };
    const result = updateStudioCamera(session, cameraId, { shot: 'close', target }, ctx);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const camera = result.value.project!.studio!.cameras[0]!;
      expect(camera.shot).toBe('close');
      expect(camera.target).toEqual(target);
      expect(camera.target).not.toBe(target);
    }
    expect(updateStudioCamera(session, 'gone', { shot: 'close' }, ctx)).toMatchObject({
      ok: false,
      error: { kind: 'studio-item-not-found', item: 'camera' },
    });
    expect(updateStudioCamera(session, cameraId, { sourceId: textSourceId }, ctx)).toMatchObject({
      ok: false,
      error: { kind: 'invalid-argument' },
    });
  });

  it('removes a camera, and rejects an unknown one', () => {
    const { session, ctx, cameraId } = full();
    const result = removeStudioCamera(session, cameraId, ctx);
    expect(result.ok && result.value.project!.studio!.cameras).toEqual([]);
    expect(removeStudioCamera(session, 'gone', ctx)).toMatchObject({
      ok: false,
      error: { kind: 'studio-item-not-found' },
    });
  });

  it('updates a person, and rejects an unknown one and an empty name', () => {
    const { session, ctx, personId } = full();
    const result = updateStudioPerson(session, personId, { name: 'Guest' }, ctx);
    expect(result.ok && result.value.project!.studio!.people[0]!.name).toBe('Guest');
    expect(updateStudioPerson(session, 'gone', { name: 'x' }, ctx)).toMatchObject({
      ok: false,
      error: { kind: 'studio-item-not-found', item: 'person' },
    });
    expect(addStudioPerson(session, { ...personDraft, name: '' }, ctx)).toMatchObject({
      ok: false,
      error: { kind: 'invalid-argument' },
    });
  });

  it('checks the person and the channel of a microphone', () => {
    const { session, ctx, micId, personId } = full();
    expect(
      addStudioMicrophone(
        session,
        {
          name: 'Mic',
          channelId: session.project!.audioMixer.channels[0]!.id,
          personId: 'nobody',
          position: { x: 1, z: 1 },
        },
        ctx,
      ),
    ).toMatchObject({ ok: false, error: { kind: 'studio-item-not-found', item: 'person' } });
    const result = updateStudioMicrophone(session, micId, { personId }, ctx);
    expect(result.ok && result.value.project!.studio!.microphones[0]!.personId).toBe(personId);
    expect(updateStudioMicrophone(session, micId, { channelId: 'gone' }, ctx)).toMatchObject({
      ok: false,
      error: { kind: 'channel-not-found' },
    });
    expect(updateStudioMicrophone(session, 'gone', { name: 'x' }, ctx)).toMatchObject({
      ok: false,
      error: { kind: 'studio-item-not-found', item: 'microphone' },
    });
  });

  it('removes a microphone, and rejects an unknown one', () => {
    const { session, ctx, micId } = full();
    const result = removeStudioMicrophone(session, micId, ctx);
    expect(result.ok && result.value.project!.studio!.microphones).toEqual([]);
    expect(removeStudioMicrophone(session, 'gone', ctx)).toMatchObject({
      ok: false,
      error: { kind: 'studio-item-not-found' },
    });
  });

  it('needs an open project', () => {
    const { ctx } = setup();
    const empty = createEmptyStudioSession();
    expect(updateStudioRoom(empty, { width: 8 }, ctx).ok).toBe(false);
    const initialized = createInitializedSession();
    expect(updateStudioRoom(initialized, { width: 8 }, ctx)).toMatchObject({
      ok: false,
      error: { kind: 'no-project' },
    });
  });
});

describe('studio commands through the service', () => {
  it('undoes and redoes a studio edit', () => {
    let session = createEmptyStudioSession();
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: createTestContext(ids()),
    });
    service.initialize();
    service.createProject({ name: 'Studio' });
    expect(service.addStudioPerson({ name: 'Host', position: { x: 3, z: 2.5 }, rotationDeg: 270 }).ok).toBe(true);
    expect(session.project!.studio!.people).toHaveLength(1);

    service.undo();
    expect(session.project!.studio).toBeUndefined();
    service.redo();
    expect(session.project!.studio!.people).toHaveLength(1);
  });

  const withServiceStudio = () => {
    let session = createEmptyStudioSession();
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: createTestContext(ids()),
    });
    service.initialize();
    service.createProject({ name: 'Studio' });
    service.addSource({ type: 'camera', name: 'Cam 1', deviceId: 'd1' });
    service.addSource({ type: 'camera', name: 'Cam 2', deviceId: 'd2' });
    const [first, second] = session.project!.sources.map((source) => source.id);
    service.addStudioPerson({ name: 'Anna', position: { x: 1.6, z: 2 }, rotationDeg: 90 });
    const camera = (name: string, sourceId: string, mode: 'auto' | 'manual', personIds: string[]) => ({
      ...cameraDraft(sourceId),
      name,
      position: { x: 4.9, z: 3.6 },
      rotationDeg: 206,
      fovDeg: 52,
      target: { mode, personIds },
    });
    return { service, get: () => session, first: first!, second: second!, camera };
  };

  it('works out the target of an automatic camera and keeps it in the same history step', () => {
    const { service, get, first, camera } = withServiceStudio();
    service.addStudioCamera(camera('K1', first, 'auto', []));
    const annaId = get().project!.studio!.people[0]!.id;
    const cameraId = get().project!.studio!.cameras[0]!.id;
    expect(get().project!.studio!.cameras[0]!.target.personIds).toEqual([annaId]);

    const steps = get().project!.history.past.length;
    service.updateStudioPerson(annaId, { position: { x: 5.5, z: 0.5 } });
    expect(get().project!.history.past).toHaveLength(steps + 1);
    expect(get().project!.studio!.cameras[0]!.target.personIds).toEqual([]);

    service.undo();
    expect(get().project!.studio!.people[0]!.position).toEqual({ x: 1.6, z: 2 });
    expect(get().project!.studio!.cameras.find((item) => item.id === cameraId)!.target.personIds).toEqual([annaId]);
  });

  it('leaves a manual camera alone', () => {
    const { service, get, first, camera } = withServiceStudio();
    service.addStudioCamera(camera('K1', first, 'manual', []));
    const annaId = get().project!.studio!.people[0]!.id;
    service.updateStudioPerson(annaId, { position: { x: 1.7, z: 2 } });
    expect(get().project!.studio!.cameras[0]!.target).toEqual({ mode: 'manual', personIds: [] });
  });

  it('works out the target when a camera goes back to automatic', () => {
    const { service, get, first, camera } = withServiceStudio();
    service.addStudioCamera(camera('K1', first, 'manual', []));
    const cameraId = get().project!.studio!.cameras[0]!.id;
    service.updateStudioCamera(cameraId, { target: { mode: 'auto', personIds: [] } });
    expect(get().project!.studio!.cameras[0]!.target.personIds).toEqual([get().project!.studio!.people[0]!.id]);
  });

  it('does not touch a loaded document', () => {
    const { service, get, first, camera } = withServiceStudio();
    service.addStudioCamera(camera('K1', first, 'auto', []));
    const loaded = structuredClone(get().project!);
    loaded.studio!.cameras[0]!.target.personIds = [];
    expect(service.openProject(loaded).ok).toBe(true);
    expect(get().project!.studio!.cameras[0]!.target.personIds).toEqual([]);
    expect(get().isDirty).toBe(false);
  });

  it('records a drag of a person as one step, with the camera target that followed', () => {
    const { service, get, first, camera } = withServiceStudio();
    service.addStudioCamera(camera('K1', first, 'auto', []));
    const annaId = get().project!.studio!.people[0]!.id;
    const steps = get().project!.history.past.length;

    service.beginGesture();
    for (const x of [2, 3, 4, 5.5]) {
      service.updateStudioPerson(annaId, { position: { x, z: 0.5 } });
    }
    service.endGesture();
    expect(get().project!.history.past).toHaveLength(steps + 1);
    expect(get().project!.studio!.cameras[0]!.target.personIds).toEqual([]);

    service.undo();
    expect(get().project!.studio!.people[0]!.position).toEqual({ x: 1.6, z: 2 });
    expect(get().project!.studio!.cameras[0]!.target.personIds).toEqual([annaId]);
  });

  it('a drag put back before it ends leaves no step', () => {
    const { service, get, first, camera } = withServiceStudio();
    service.addStudioCamera(camera('K1', first, 'auto', []));
    const annaId = get().project!.studio!.people[0]!.id;
    const steps = get().project!.history.past.length;

    service.beginGesture();
    service.updateStudioPerson(annaId, { position: { x: 5.5, z: 0.5 } });
    service.updateStudioPerson(annaId, { position: { x: 1.6, z: 2 } });
    service.endGesture();
    expect(get().project!.history.past).toHaveLength(steps);
    expect(get().project!.studio!.cameras[0]!.target.personIds).toEqual([annaId]);
  });
});
