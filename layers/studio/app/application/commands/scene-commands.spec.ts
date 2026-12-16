import { describe, expect, it } from 'vitest';

import { createSessionWithProject } from '../../test-utils/studio-session-fixtures';
import { addAsset } from './asset-commands';
import { addLayer } from './layer-commands';
import {
  createScene,
  deleteScene,
  duplicateScene,
  moveSceneRelative,
  renameScene,
  sceneEntryTransition,
  setSceneBackground,
  setSceneEntryTransition,
} from './scene-commands';
import { selectLayer } from './session-commands';
import { addSource } from './source-commands';
import { addTransition } from './transition-commands';

describe('scene commands', () => {
  it('creates, renames, duplicates, and deletes scenes', () => {
    const { session: initial, ctx } = createSessionWithProject([
      'p1',
      's1',
      's2',
      'dup-scene',
      'el1',
      'el2',
      'grp1',
      'fx1',
      'src1',
    ]);
    let session = initial;
    const firstSceneId = session.project!.scenes[0]!.id;

    const renamed = renameScene(session, firstSceneId, 'Intro', ctx);
    expect(renamed.ok).toBe(true);
    if (renamed.ok) {
      session = renamed.value;
      expect(session.project?.scenes[0]?.name).toBe('Intro');
      expect(session.isDirty).toBe(true);
    }

    const sourceAdded = addSource(session, { type: 'text', name: 'Label', content: 'A' }, ctx);
    if (sourceAdded.ok) {
      session = sourceAdded.value;
    }
    const sourceId = session.project!.sources[0]!.id;
    const layerAdded = addLayer(session, firstSceneId, sourceId, undefined, ctx);
    if (layerAdded.ok) {
      session = layerAdded.value;
    }

    const duplicated = duplicateScene(session, firstSceneId, ctx);
    expect(duplicated.ok).toBe(true);
    if (duplicated.ok) {
      session = duplicated.value;
      expect(session.project?.scenes).toHaveLength(2);
      const copy = session.project!.scenes[1]!;
      expect(copy.id).not.toBe(firstSceneId);
      expect(copy.name).toBe('Intro copy');
      expect(copy.elements[0]?.id).not.toBe(session.project!.scenes[0]!.elements[0]?.id);
      const originalElement = session.project!.scenes[0]!.elements[0];
      const copiedElement = copy.elements[0];
      expect(originalElement?.type).not.toBe('overlay');
      expect(copiedElement?.type).not.toBe('overlay');
      expect(originalElement).toBeDefined();
      expect(copiedElement).toBeDefined();
      if (
        originalElement &&
        copiedElement &&
        originalElement.type !== 'overlay' &&
        copiedElement.type !== 'overlay' &&
        originalElement.type !== 'audioVisual' &&
        copiedElement.type !== 'audioVisual'
      ) {
        expect(copiedElement.sourceId).toBe(originalElement.sourceId);
      }
      expect(copy.elements[0]?.transform).not.toBe(session.project!.scenes[0]!.elements[0]?.transform);
      expect(session.editor.activeSceneId).toBe(copy.id);
    }

    const created = createScene(session, 'Outro', ctx);
    expect(created.ok).toBe(true);
    if (created.ok) {
      session = created.value;
      expect(session.project?.scenes).toHaveLength(3);
    }

    const activeId = session.editor.activeSceneId!;
    const deleted = deleteScene(session, activeId, ctx);
    expect(deleted.ok).toBe(true);
    if (deleted.ok) {
      session = deleted.value;
      expect(session.project?.scenes.some((scene) => scene.id === activeId)).toBe(false);
      expect(session.editor.selectedElementIds).toEqual([]);
    }
  });

  it('rejects deleting the last scene', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1']);
    const sceneId = session.project!.scenes[0]!.id;
    const before = structuredClone(session);
    const result = deleteScene(session, sceneId, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('rule-violation');
    }
    expect(session).toEqual(before);
  });

  it('clears selection when deleting active scene', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1', 's2', 'layer1', 'src1']);
    let current = session;
    const source = addSource(current, { type: 'text', name: 'T', content: 'x' }, ctx);
    if (source.ok) {
      current = source.value;
    }
    const scene1 = current.project!.scenes[0]!.id;
    const added = addLayer(current, scene1, current.project!.sources[0]!.id, undefined, ctx);
    if (added.ok) {
      current = added.value;
    }
    const layerId = current.project!.scenes[0]!.elements[0]!.id;
    const selected = selectLayer(current, layerId);
    if (selected.ok) {
      current = selected.value;
    }

    const secondScene = createScene(current, 'B', ctx);
    if (secondScene.ok) {
      current = secondScene.value;
    }

    const active = current.editor.activeSceneId!;
    const deleted = deleteScene(current, active, ctx);
    expect(deleted.ok).toBe(true);
    if (deleted.ok) {
      expect(deleted.value.editor.selectedElementIds).toEqual([]);
      expect(deleted.value.editor.activeSceneId).not.toBe(active);
    }
  });

  it('moves scenes up and down in the list', () => {
    const { session: initial, ctx } = createSessionWithProject(['p1', 's1', 's2']);
    let session = initial;
    const firstId = session.project!.scenes[0]!.id;

    const second = createScene(session, 'Second', ctx);
    expect(second.ok).toBe(true);
    if (second.ok) {
      session = second.value;
    }
    const secondId = session.project!.scenes[1]!.id;

    const movedUp = moveSceneRelative(session, secondId, 'up', ctx);
    expect(movedUp.ok).toBe(true);
    if (movedUp.ok) {
      session = movedUp.value;
      expect(session.project!.scenes.map((scene) => scene.id)).toEqual([secondId, firstId]);
    }

    const movedDown = moveSceneRelative(session, secondId, 'down', ctx);
    expect(movedDown.ok).toBe(true);
    if (movedDown.ok) {
      expect(movedDown.value.project!.scenes.map((scene) => scene.id)).toEqual([firstId, secondId]);
    }
  });

  it('sets a color background and an image asset, and rejects a missing image', () => {
    const { session, ctx } = createSessionWithProject();
    const sceneId = session.editor.activeSceneId;
    expect(sceneId).toBeTruthy();
    if (!sceneId) {
      return;
    }

    const colored = setSceneBackground(session, sceneId, { kind: 'color', color: '#ffffff' }, ctx);
    expect(colored.ok).toBe(true);
    if (colored.ok) {
      expect(colored.value.project?.scenes.find((scene) => scene.id === sceneId)?.background).toEqual({
        kind: 'color',
        color: '#ffffff',
      });
    }

    const missing = setSceneBackground(session, sceneId, { kind: 'image', assetId: 'missing-asset' }, ctx);
    expect(missing.ok).toBe(false);

    const added = addAsset(
      session,
      {
        name: 'Plate',
        type: 'image',
        location: { kind: 'remoteUrl', url: 'https://example.com/plate.png' },
        availability: 'available',
      },
      ctx,
    );
    expect(added.ok).toBe(true);
    if (!added.ok) {
      return;
    }
    const assetId = added.value.project?.assets[0]?.id;
    expect(assetId).toBeTruthy();
    if (!assetId) {
      return;
    }
    const imaged = setSceneBackground(added.value, sceneId, { kind: 'image', assetId }, ctx);
    expect(imaged.ok).toBe(true);
    if (imaged.ok) {
      expect(imaged.value.project?.scenes.find((scene) => scene.id === sceneId)?.background).toEqual({
        kind: 'image',
        assetId,
      });
    }
  });

  describe('entry transition', () => {
    const twoScenes = () => {
      const { session, ctx } = createSessionWithProject(['p1', 's1', 's2', 't1', 't2', 't3']);
      const second = createScene(session, 'Scene 2', ctx);
      if (!second.ok) {
        throw new Error('no second scene');
      }
      const [first, other] = second.value.project!.scenes;
      return { session: second.value, ctx, first: first!.id, other: other!.id };
    };
    const fades = (session: { project: { transitions: { type: string }[] } | null }) =>
      session.project!.transitions.filter((transition) => transition.type === 'fade');

    it('adds a linear fade and points the scene at it', () => {
      const { session, ctx, other } = twoScenes();
      const set = setSceneEntryTransition(session, other, { kind: 'fade', durationMs: 500 }, ctx);
      expect(set.ok).toBe(true);
      if (!set.ok) {
        return;
      }
      const project = set.value.project!;
      expect(project.transitions).toHaveLength(1);
      expect(project.transitions[0]).toMatchObject({
        type: 'fade',
        durationMs: 500,
        easing: 'linear',
        settings: { curve: 'linear' },
      });
      expect(project.scenes[1]!.settings.defaultTransitionId).toBe(project.transitions[0]!.id);
      expect(sceneEntryTransition(project, other)).toEqual({ kind: 'fade', durationMs: 500 });
      expect(sceneEntryTransition(project, project.scenes[0]!.id)).toEqual({ kind: 'cut' });
    });

    it('reuses a fade of the same length for another scene', () => {
      const { session, ctx, first, other } = twoScenes();
      const one = setSceneEntryTransition(session, other, { kind: 'fade', durationMs: 300 }, ctx);
      expect(one.ok).toBe(true);
      if (!one.ok) {
        return;
      }
      const both = setSceneEntryTransition(one.value, first, { kind: 'fade', durationMs: 300 }, ctx);
      expect(both.ok).toBe(true);
      if (both.ok) {
        const project = both.value.project!;
        expect(project.transitions).toHaveLength(1);
        expect(project.scenes[0]!.settings.defaultTransitionId).toBe(project.scenes[1]!.settings.defaultTransitionId);
      }
    });

    it('removes a fade that no scene uses any more', () => {
      const { session, ctx, first, other } = twoScenes();
      const added = setSceneEntryTransition(session, other, { kind: 'fade', durationMs: 300 }, ctx);
      expect(added.ok).toBe(true);
      if (!added.ok) {
        return;
      }
      // The same scene moves to a longer fade: the 300 ms fade is no longer used.
      const longer = setSceneEntryTransition(added.value, other, { kind: 'fade', durationMs: 1000 }, ctx);
      expect(longer.ok).toBe(true);
      if (!longer.ok) {
        return;
      }
      expect(fades(longer.value).map((fade) => (fade as { durationMs: number }).durationMs)).toEqual([1000]);
      // A fade another scene still uses stays.
      const shared = setSceneEntryTransition(longer.value, first, { kind: 'fade', durationMs: 1000 }, ctx);
      expect(shared.ok).toBe(true);
      if (!shared.ok) {
        return;
      }
      const cut = setSceneEntryTransition(shared.value, other, { kind: 'cut' }, ctx);
      expect(cut.ok).toBe(true);
      if (!cut.ok) {
        return;
      }
      expect(cut.value.project!.scenes[1]!.settings.defaultTransitionId).toBeNull();
      expect(fades(cut.value)).toHaveLength(1);
      const none = setSceneEntryTransition(cut.value, first, { kind: 'cut' }, ctx);
      expect(none.ok && fades(none.value)).toHaveLength(0);
    });

    it('keeps transitions of other types', () => {
      const { session, ctx, other } = twoScenes();
      const slide = addTransition(
        session,
        { type: 'slide', durationMs: 400, easing: 'ease-out', settings: { direction: 'left' } },
        ctx,
      );
      expect(slide.ok).toBe(true);
      if (!slide.ok) {
        return;
      }
      const set = setSceneEntryTransition(slide.value, other, { kind: 'fade', durationMs: 300 }, ctx);
      expect(set.ok && set.value.project!.transitions.map((transition) => transition.type)).toEqual(['slide', 'fade']);
    });

    it('shows a transition the menu does not set as other', () => {
      const { session, ctx, other } = twoScenes();
      const slide = addTransition(
        session,
        { type: 'slide', durationMs: 400, easing: 'ease-out', settings: { direction: 'left' } },
        ctx,
      );
      if (!slide.ok) {
        throw new Error('no slide');
      }
      const id = slide.value.project!.transitions[0]!.id;
      const assigned = structuredClone(slide.value.project!);
      assigned.scenes[1]!.settings.defaultTransitionId = id;
      expect(sceneEntryTransition(assigned, other)).toEqual({ kind: 'other', type: 'slide' });
      assigned.scenes[1]!.settings.defaultTransitionId = 'gone';
      expect(sceneEntryTransition(assigned, other)).toEqual({ kind: 'cut' });
    });

    it('refuses an unknown scene and a fade without a length', () => {
      const { session, ctx, other } = twoScenes();
      expect(setSceneEntryTransition(session, 'nope', { kind: 'cut' }, ctx)).toMatchObject({
        ok: false,
        error: { kind: 'scene-not-found' },
      });
      for (const durationMs of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(setSceneEntryTransition(session, other, { kind: 'fade', durationMs }, ctx)).toMatchObject({
          ok: false,
          error: { kind: 'invalid-argument' },
        });
      }
    });
  });
});
