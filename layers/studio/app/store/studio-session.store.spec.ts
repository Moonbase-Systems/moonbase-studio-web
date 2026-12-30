import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';

import { createEmptyProject } from '../models/project.domain';
import { useStudioSessionStore } from './studio-session.store';

describe('useStudioSessionStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('exposes session computed state and delegates actions', () => {
    const store = useStudioSessionStore();
    expect(store.isInitialized).toBe(false);

    expect(store.initialize().ok).toBe(true);
    expect(store.isInitialized).toBe(true);

    const created = store.createProject({ name: 'From Store' });
    expect(created.ok).toBe(true);
    expect(store.project?.name).toBe('From Store');
    expect(store.project?.scenes).toEqual([]);
    expect(store.activeSceneId).toBeNull();
    expect(store.isDirty).toBe(false);
  });

  it('chooses a director and sets a value, each with a step to undo', () => {
    const store = useStudioSessionStore();
    store.initialize();
    store.createProject({ name: 'Director' });
    expect(store.setDirectorPlugin('a.director').ok).toBe(true);
    expect(store.setDirectorValue('a.director', 'minShotMs', 4500).ok).toBe(true);
    expect(store.project?.settings.director).toEqual({
      plugin: 'a.director',
      values: { 'a.director': { minShotMs: 4500 } },
    });
    store.undo();
    expect(store.project?.settings.director).toEqual({ plugin: 'a.director', values: {} });
    store.undo();
    expect(store.project?.settings.director).toBeUndefined();
  });

  describe('a lent project', () => {
    const setUp = () => {
      const store = useStudioSessionStore();
      store.initialize();
      store.createProject({ name: 'Mine' });
      store.createScene('One');
      store.createScene('Two');
      store.setActiveScene(store.project!.scenes[1]!.id);
      return store;
    };
    const lent = () => createEmptyProject({ id: crypto.randomUUID(), name: 'Demo', type: 'general', sceneId: 'demo' });

    it('leaves the project of the user as it was, with its undo and unsaved changes', () => {
      const store = setUp();
      const { project, activeSceneId } = store;
      expect(store.lendProject(lent())).toBe(true);
      expect(store.project?.name).toBe('Demo');
      expect([store.lent, store.isDirty, store.canUndo]).toEqual([true, false, false]);
      store.createScene('Not mine');
      expect(store.ownProject).toBe(project);
      expect(store.ownDirty).toBe(true);

      store.returnProject();
      expect(store.project).toBe(project);
      expect([store.lent, store.isDirty, store.activeSceneId]).toEqual([false, true, activeSceneId]);
      store.undo();
      expect(store.project?.scenes.map(({ name }) => name)).toEqual(['One']);
    });

    it('keeps the first project when another one is lent, and lands an open drag before', () => {
      const store = setUp();
      store.beginGesture();
      store.renameScene(store.activeSceneId!, 'Dragged');
      store.lendProject(lent());
      expect(store.gestureActive).toBe(false);
      store.lendProject(lent());
      store.returnProject();
      expect(store.project?.name).toBe('Mine');
      store.undo();
      expect(store.project?.scenes.map(({ name }) => name)).toEqual(['One', 'Two']);
      store.returnProject();
      expect(store.project?.name).toBe('Mine');
    });

    it('is refused while the document is saved, or when it is not valid', () => {
      const store = setUp();
      store.documentWork = 1;
      expect(store.lendProject(lent())).toBe(false);
      store.documentWork = 0;
      expect(store.lendProject({ ...lent(), name: '' })).toBe(false);
      expect([store.lent, store.project?.name]).toEqual([false, 'Mine']);
    });
  });
});
