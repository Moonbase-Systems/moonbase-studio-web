import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope } from 'vue';

import type { Tour } from '../../../tour/app/models/tour.domain';
import { useTourStore } from '../../../tour/app/store/tour.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { useTourPreparation } from './useTourPreparation';

const TRIAL: Tour = {
  id: 'trial',
  nameKey: 'name',
  project: 'current',
  steps: [{ id: 'scene', prepare: 'scene-open', titleKey: 'title', bodyKey: 'body' }],
};

describe('useTourPreparation', () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('shows the Editor and the part, and leaves the document alone', () => {
    const store = useStudioSessionStore();
    const tours = useTourStore();
    store.initialize();
    store.createProject();
    store.createScene();
    store.markSaved();
    store.setWorkspaceView('controller');
    expect(store.workspaceView).toBe('controller');
    const { project, isDirty } = store;
    const show = vi.fn();
    const scope = effectScope();
    scope.run(() => useTourPreparation('scene-open', show));
    tours.registerTour(TRIAL);

    tours.start('trial');
    expect(store.workspaceView).toBe('editor');
    expect(show).toHaveBeenCalledTimes(1);
    tours.start('trial');
    expect(store.project).toBe(project);
    expect(isDirty).toBe(false);
    expect(store.isDirty).toBe(false);

    scope.stop();
    store.setWorkspaceView('studio');
    tours.start('trial');
    expect(store.workspaceView).toBe('studio');
    expect(show).toHaveBeenCalledTimes(2);
  });

  it('shows the view "Controller" for the preparation of that name', () => {
    const store = useStudioSessionStore();
    const tours = useTourStore();
    store.initialize();
    store.createProject();
    expect(store.workspaceView).toBe('editor');
    const scope = effectScope();
    scope.run(() => useTourPreparation('controller'));
    tours.registerTour({ ...TRIAL, steps: [{ ...TRIAL.steps[0]!, prepare: 'controller' }] });
    tours.start('trial');
    expect(store.workspaceView).toBe('controller');
    scope.stop();
  });
});
