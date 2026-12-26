import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';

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
});
