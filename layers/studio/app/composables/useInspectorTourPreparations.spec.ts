import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { effectScope, nextTick } from 'vue';

import { useTourStore } from '../../../tour/app/store/tour.store';
import { createSourceDefinitionForPanelKey } from '../application/add-element-definitions';
import type { StudioTourPreparation, StudioTourView } from '../application/studio-tours';
import { useStudioSessionStore } from '../store/studio-session.store';
import { type InspectorPart, useInspectorReveal } from './useInspectorReveal';
import { useInspectorTourPreparations } from './useInspectorTourPreparations';

describe('useInspectorTourPreparations', () => {
  let scope = effectScope();

  beforeEach(() => {
    setActivePinia(createPinia());
    scope = effectScope();
  });
  afterEach(() => scope.stop());

  const open = () => {
    const store = useStudioSessionStore();
    const tours = useTourStore();
    store.initialize();
    store.createProject();
    const view = (): StudioTourView => ({
      project: store.project,
      activeSceneId: store.activeSceneId,
      selectedElementIds: store.selectedLayerIds,
      selectedGlobalChannelId: store.selectedGlobalChannelId,
    });
    scope.run(() => useInspectorTourPreparations(view));
    const prepare = (name: StudioTourPreparation) => {
      tours.registerTour({
        id: name,
        nameKey: 'name',
        project: 'current',
        steps: [{ id: 'one', prepare: name, titleKey: 'title', bodyKey: 'body' }],
      });
      tours.start(name);
    };
    return { store, prepare };
  };

  const answers = () => {
    const parts: InspectorPart[] = [];
    scope.run(() => useInspectorReveal((part) => parts.push(part)));
    return parts;
  };

  it('selects the camera, also in another scene, asks for its tab, and leaves the document alone', async () => {
    const { store, prepare } = open();
    store.createScene();
    const filled = store.activeSceneId;
    if (!filled) {
      throw new Error('no scene');
    }
    for (const key of ['camera', 'text'] as const) {
      store.addSource(createSourceDefinitionForPanelKey(key, key));
      store.addLayer(filled, store.project?.sources.at(-1)?.id ?? '', { name: key });
    }
    store.createScene();
    store.markSaved();
    const { project } = store;

    prepare('live-source');
    expect(store.activeSceneId).toBe(filled);
    expect(store.activeScene?.elements.find(({ id }) => id === store.selectedLayerId)?.type).toBe('camera');
    // The inspector of the new selection appears a moment later and still answers.
    expect(answers()).toEqual([{ rail: 'source' }]);
    await nextTick();
    expect(answers()).toEqual([]);

    const selected = store.selectedLayerId;
    prepare('element-transform');
    expect(store.selectedLayerId).toBe(selected);
    expect(store.project).toBe(project);
    expect(store.isDirty).toBe(false);
  });

  it('keeps the selected channel, and takes a global one when none is selected', () => {
    const { store, prepare } = open();
    store.addAudioChannel({ name: 'One', sourceIds: [], global: true });
    store.addAudioChannel({ name: 'Two', sourceIds: [], global: true });
    const [one, two] = store.project?.audioMixer.channels.map(({ id }) => id) ?? [];
    if (!one || !two) {
      throw new Error('no channels');
    }
    store.selectGlobalChannel(two);
    prepare('channel-effects');
    expect(store.selectedGlobalChannelId).toBe(two);
    store.clearSelection();
    prepare('channel-advanced');
    expect(store.selectedGlobalChannelId).toBe(one);
    expect(answers()).toEqual([{ rail: 'source', advanced: true }]);
  });

  it('changes nothing without an element or a channel to show', () => {
    const { store, prepare } = open();
    store.createScene();
    prepare('element-transform');
    prepare('channel-settings');
    expect(store.selectedLayerId).toBeNull();
    expect(store.selectedGlobalChannelId).toBeNull();
    expect(answers()).toEqual([]);
  });
});
