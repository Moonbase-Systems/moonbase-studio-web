import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref, watch } from 'vue';

import type { ElementId } from '../models/ids.domain';
import type { Project } from '../models/project.domain';
import type { TextElement } from '../models/scene-elements/text-element.domain';
import { measureDynamicTextFrame } from '../playback/measure-text-frame';
import { useStudioSessionStore } from '../store/studio-session.store';
import { useDynamicTextFrames } from './useDynamicTextFrames';

const fonts = vi.hoisted(() => ({}) as { settled: { value: boolean }; revision: { value: number }; ready: boolean });
vi.mock('../infrastructure/fonts/program-fonts', () => {
  Object.assign(fonts, { settled: ref(true), revision: ref(0), ready: true });
  return { programFonts: Object.assign(fonts, { isReady: () => fonts.ready }) };
});

describe('useDynamicTextFrames', () => {
  let scope = effectScope();

  beforeEach(() => {
    setActivePinia(createPinia());
    scope = effectScope();
    fonts.settled.value = true;
    fonts.revision.value = 0;
    fonts.ready = true;
  });
  afterEach(() => scope.stop());

  /** A project saved with frames too narrow: one text sized by its content in each scene, one by hand. */
  const savedProject = (withText = true): Project => {
    const store = useStudioSessionStore();
    store.initialize();
    store.createProject();
    store.createScene();
    store.createScene();
    if (withText) {
      store.addSource({ type: 'text', name: 'Title', content: 'Hello there' });
      const sourceId = store.project!.sources.at(-1)!.id;
      const [first, second] = store.project!.scenes.map((scene) => scene.id);
      store.addLayer(first!, sourceId);
      store.addLayer(first!, sourceId);
      store.addLayer(second!, sourceId);
      const byHand = store.project!.scenes[0]!.elements[1]!.id as ElementId;
      store.updateLayer(first!, byHand, { transform: { width: 20, height: 30 } });
    }
    const project = structuredClone(store.project!);
    for (const element of project.scenes.flatMap((scene) => scene.elements)) {
      if (element.type === 'text' && element.settings.sizing === 'dynamic') {
        element.transform.width = 7;
      }
    }
    store.closeProject();
    return project;
  };

  const open = async (project: Project) => {
    const store = useStudioSessionStore();
    scope.run(() => useDynamicTextFrames());
    expect(store.openProject(project).ok).toBe(true);
    await nextTick();
    return store;
  };

  const texts = () =>
    useStudioSessionStore().project!.scenes.flatMap((scene) => scene.elements) as unknown as TextElement[];
  const widths = () => texts().map((element) => element.transform.width);

  it('corrects the frames of dynamic text in every scene and leaves the one sized by hand', async () => {
    const project = savedProject();
    const store = await open(project);

    const whole = measureDynamicTextFrame(texts()[0]!.settings).width;
    expect(whole).toBeGreaterThan(20);
    expect(widths()).toEqual([whole, 20, whole]);
    expect(texts()[1]).toEqual(project.scenes[0]!.elements[1]);
    expect(store.isDirty).toBe(true);
  });

  it('is not a step to undo', async () => {
    const store = await open(savedProject());
    expect(store.project!.history.past).toEqual([]);
    expect(store.canUndo).toBe(false);

    const corrected = widths();
    store.renameScene(store.project!.scenes[0]!.id, 'Start');
    store.undo();
    expect(widths()).toEqual(corrected);
  });

  it('leaves a project without text, or with frames that already fit, as it was opened', async () => {
    const store = await open(savedProject(false));
    expect(store.isDirty).toBe(false);

    store.openProject(savedProject());
    await nextTick();
    const corrected = structuredClone(store.project!);
    store.closeProject();
    await nextTick();
    store.openProject(corrected);
    await nextTick();
    expect(store.isDirty).toBe(false);
    expect(store.project!.metadata.updatedAt).toBe(corrected.metadata.updatedAt);
  });

  it('waits for the font files, and measures again when a late one arrives', async () => {
    fonts.settled.value = false;
    const store = await open(savedProject());
    expect(widths()).toEqual([7, 20, 7]);

    fonts.ready = false;
    fonts.settled.value = true;
    await nextTick();
    expect(widths()).toEqual([7, 20, 7]);
    expect(store.isDirty).toBe(false);

    fonts.ready = true;
    fonts.revision.value += 1;
    await nextTick();
    const whole = measureDynamicTextFrame(texts()[0]!.settings).width;
    expect(widths()).toEqual([whole, 20, whole]);
  });

  it('lets the other watchers see the project as it was opened first', async () => {
    const seen: number[] = [];
    const store = useStudioSessionStore();
    const project = savedProject();
    scope.run(() => {
      useDynamicTextFrames();
      watch(
        () => store.project,
        (now) => now && seen.push(now.scenes[0]!.elements[0]!.transform.width),
      );
    });
    store.openProject(project);
    await nextTick();
    expect(seen).toEqual([7, measureDynamicTextFrame(texts()[0]!.settings).width]);
  });
});
