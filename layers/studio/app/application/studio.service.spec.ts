import { describe, expect, it } from 'vitest';

import { createTestContext } from '../test-utils/studio-session-fixtures';
import { createEmptyStudioSession } from './session';
import { createStudioService } from './studio.service';

describe('createStudioService', () => {
  it('commits session state only after successful commands', () => {
    let session = createEmptyStudioSession();
    const ctx = createTestContext(['p1', 's1', 'h1']);
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: ctx,
    });

    expect(service.initialize().ok).toBe(true);
    expect(session.isInitialized).toBe(true);

    const failed = service.createScene('Scene');
    expect(failed.ok).toBe(false);

    expect(service.createProject({ name: 'Demo' }).ok).toBe(true);
    expect(session.project?.name).toBe('Demo');
    service.createScene('Scene 1');
    const sceneId = session.project!.scenes[0]!.id;

    const dirtyBefore = session.isDirty;
    expect(service.setActiveScene(sceneId).ok).toBe(true);
    expect(session.isDirty).toBe(dirtyBefore);
  });

  it('records undoable project edits and restores them with undo/redo', () => {
    let session = createEmptyStudioSession();
    const ctx = createTestContext(['p1', 's1', 'h1', 'h2', 'h3', 'h4']);
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: ctx,
    });

    service.initialize();
    service.createProject({ name: 'Original' });
    service.createScene('Scene 1');
    const sceneId = session.project!.scenes[0]!.id;

    expect(session.project!.history.past).toHaveLength(1);

    expect(service.renameScene(sceneId, 'Renamed').ok).toBe(true);
    expect(session.project!.scenes[0]!.name).toBe('Renamed');
    expect(session.project!.history.past).toHaveLength(2);

    service.undo();
    expect(session.project!.scenes[0]!.name).toBe('Scene 1');
    expect(session.project!.history.future).toHaveLength(1);

    service.redo();
    expect(session.project!.scenes[0]!.name).toBe('Renamed');
    expect(session.project!.history.past).toHaveLength(2);
    expect(session.project!.history.future).toHaveLength(0);
  });

  it('undoes every edit of one gesture in a single step', () => {
    let session = createEmptyStudioSession();
    const ctx = createTestContext(['p1', 's1', 'src1', 'l1', 'h1', 'h2', 'h3', 'h4', 'h5']);
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: ctx,
    });

    service.initialize();
    service.createProject({ name: 'Gesture' });
    service.createScene('Scene 1');
    const sceneId = session.project!.scenes[0]!.id;
    service.addSource({ type: 'shape', name: 'Box', shapeKind: 'rect' });
    service.addLayer(sceneId, session.project!.sources[0]!.id);
    const layerId = session.project!.scenes[0]!.elements[0]!.id;
    const startX = session.project!.scenes[0]!.elements[0]!.transform.x;
    const pastBefore = session.project!.history.past.length;

    service.beginGesture();
    for (const x of [10, 20, 30]) {
      service.updateLayer(sceneId, layerId, { transform: { x } });
    }
    service.endGesture();

    expect(session.project!.history.past).toHaveLength(pastBefore + 1);
    service.undo();
    expect(session.project!.scenes[0]!.elements[0]!.transform.x).toBe(startX);
  });

  it('records nothing for a gesture that changed nothing', () => {
    let session = createEmptyStudioSession();
    const ctx = createTestContext(['p1', 's1', 'h1']);
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: ctx,
    });

    service.initialize();
    service.createProject({ name: 'Click' });
    service.createScene('Scene 1');
    const pastBefore = session.project!.history.past.length;

    service.beginGesture();
    service.endGesture();

    expect(session.project!.history.past).toHaveLength(pastBefore);
  });

  it('clears redo stack when a new edit happens after undo', () => {
    let session = createEmptyStudioSession();
    const ctx = createTestContext(['p1', 's1', 'h1', 'h2', 'h3', 'h4']);
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: ctx,
    });

    service.initialize();
    service.createProject({ name: 'Demo' });
    service.createScene('A');
    const sceneId = session.project!.scenes[0]!.id;
    service.renameScene(sceneId, 'B');
    service.undo();
    expect(session.project!.history.future).toHaveLength(1);

    service.renameScene(sceneId, 'C');
    expect(session.project!.history.future).toHaveLength(0);
    expect(session.project!.scenes[0]!.name).toBe('C');
  });

  it('does not record selection changes in history', () => {
    let session = createEmptyStudioSession();
    const ctx = createTestContext(['p1', 's1', 'src1', 'l1', 'h1', 'h2', 'h3']);
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: ctx,
    });

    service.initialize();
    service.createProject({ name: 'Demo' });
    service.createScene('Scene');
    const pastAfterScene = session.project!.history.past.length;

    service.addSource({ type: 'text', name: 'T', content: 'x' });
    const sceneId = session.project!.scenes[0]!.id;
    const sourceId = session.project!.sources[0]!.id;
    service.addLayer(sceneId, sourceId);
    const layerId = session.project!.scenes[0]!.elements[0]!.id;
    const pastAfterLayer = session.project!.history.past.length;

    service.selectLayer(layerId);
    expect(session.project!.history.past).toHaveLength(pastAfterLayer);
    expect(pastAfterLayer).toBeGreaterThan(pastAfterScene);
  });

  it('collapses transaction steps into one history entry', () => {
    let session = createEmptyStudioSession();
    const ctx = createTestContext(['p1', 's1', 'src1', 'l1', 'h1', 'h2', 'h3']);
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: ctx,
    });

    service.initialize();
    service.createProject({ name: 'Demo' });
    service.createScene('Scene');
    const pastBefore = session.project!.history.past.length;
    const sceneId = session.project!.scenes[0]!.id;

    service.runTransaction(() => {
      const source = service.addSource({ type: 'text', name: 'Label', content: 'Hi' });
      if (!source.ok) {
        return source;
      }
      const sourceId = session.project!.sources.at(-1)!.id;
      return service.addLayer(sceneId, sourceId);
    });

    expect(session.project!.history.past).toHaveLength(pastBefore + 1);
    expect(session.project!.scenes[0]!.elements).toHaveLength(1);

    service.undo();
    expect(session.project!.sources).toHaveLength(0);
    expect(session.project!.scenes[0]!.elements).toHaveLength(0);
    expect(session.project!.history.future).toHaveLength(1);

    service.redo();
    expect(session.project!.sources).toHaveLength(1);
    expect(session.project!.scenes[0]!.elements).toHaveLength(1);
    expect(session.project!.history.future).toHaveLength(0);
  });

  it('rolls back a transaction when a later command fails', () => {
    let session = createEmptyStudioSession();
    const ctx = createTestContext(['p1', 's1', 'src1', 'h1', 'h2']);
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: ctx,
    });

    service.initialize();
    service.createProject({ name: 'Demo' });
    service.createScene('Scene');
    const pastBefore = session.project!.history.past.length;
    const sceneId = session.project!.scenes[0]!.id;

    const result = service.runTransaction(() => {
      const source = service.addSource({ type: 'text', name: 'Label', content: 'Hi' });
      if (!source.ok) {
        return source;
      }
      return service.addLayer(sceneId, 'missing-source');
    });

    expect(result.ok).toBe(false);
    expect(session.project!.sources).toHaveLength(0);
    expect(session.project!.scenes[0]!.elements).toHaveLength(0);
    expect(session.project!.history.past).toHaveLength(pastBefore);
    expect(session.project!.history.future).toHaveLength(0);
  });

  it('keeps a no-op transaction that returns undefined', () => {
    let session = createEmptyStudioSession();
    const ctx = createTestContext(['p1', 's1', 'h1']);
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: ctx,
    });

    service.initialize();
    service.createProject({ name: 'Demo' });
    service.createScene('Scene');
    const pastBefore = session.project!.history.past.length;

    const result = service.runTransaction(() => undefined);

    expect(result.ok).toBe(true);
    expect(session.project!.history.past).toHaveLength(pastBefore);
    expect(session.project!.name).toBe('Demo');
  });

  it('undoes a scene entry transition in one step', () => {
    let session = createEmptyStudioSession();
    const ctx = createTestContext(['p1', 's1', 'h1', 't1', 'h2', 'h3', 'h4']);
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: ctx,
    });
    service.initialize();
    service.createProject({ name: 'Demo' });
    service.createScene('Scene 1');
    const sceneId = session.project!.scenes[0]!.id;
    const before = session.project!.history.past.length;

    expect(service.setSceneEntryTransition(sceneId, { kind: 'fade', durationMs: 500 }).ok).toBe(true);
    expect(session.project!.history.past).toHaveLength(before + 1);
    expect(session.project!.transitions).toHaveLength(1);
    expect(session.project!.scenes[0]!.settings.defaultTransitionId).toBe(session.project!.transitions[0]!.id);

    service.undo();
    expect(session.project!.transitions).toHaveLength(0);
    expect(session.project!.scenes[0]!.settings.defaultTransitionId).toBeNull();
    expect(session.project!.history.past).toHaveLength(before);

    service.redo();
    expect(session.project!.transitions).toHaveLength(1);
    expect(session.project!.scenes[0]!.settings.defaultTransitionId).toBe(session.project!.transitions[0]!.id);
  });

  it('drops the studio selection when undo removes the selected camera', () => {
    let session = createEmptyStudioSession();
    const ctx = createTestContext(['p1', 's1', 'src', 'cam', 'h1', 'h2', 'h3', 'h4']);
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: ctx,
    });
    service.initialize();
    service.createProject({ name: 'Demo' });
    service.addSource({ type: 'camera', name: 'Cam', deviceId: 'd' });
    const sourceId = session.project!.sources[0]!.id;
    const before = session.project!.history.past.length;
    service.addStudioCamera({
      name: 'K1',
      sourceId,
      position: { x: 1, z: 1 },
      height: 1.4,
      rotationDeg: 0,
      fovDeg: 60,
      shot: 'medium',
      priority: 3,
      target: { mode: 'auto', personIds: [] },
    });
    const id = session.project!.studio!.cameras[0]!.id;
    const afterAdd = session.project!.history.past.length;
    expect(afterAdd).toBe(before + 1);

    service.selectStudioItem({ kind: 'camera', id });
    expect(session.editor.studioSelection).toEqual({ kind: 'camera', id });
    expect(session.project!.history.past).toHaveLength(afterAdd);

    service.undo();
    expect(session.project!.studio?.cameras ?? []).toHaveLength(0);
    expect(session.editor.studioSelection).toBeNull();
  });

  it('keeps the workspace view when a project is created', () => {
    let session = createEmptyStudioSession();
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: createTestContext(['p1']),
    });
    service.initialize();
    service.setWorkspaceView('studio');
    expect(session.editor.workspaceView).toBe('studio');
    service.createProject({ name: 'Demo' });
    expect(session.editor.workspaceView).toBe('studio');
  });
});
