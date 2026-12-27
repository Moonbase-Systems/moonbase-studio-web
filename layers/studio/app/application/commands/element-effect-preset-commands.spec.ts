import { describe, expect, it } from 'vitest';

import { createDefaultEffect } from '../../models/effects';
import type { AssetId } from '../../models/ids.domain';
import { parseProjectFile, serializeProjectFile } from '../../serialization/project-file';
import { createSessionWithProject } from '../../test-utils/studio-session-fixtures';
import { addAsset, removeAsset } from './asset-commands';
import {
  applyElementEffectPreset,
  removeElementEffectPreset,
  saveElementEffectPreset,
} from './element-effect-preset-commands';
import { addLayer, updateLayer } from './layer-commands';
import { addSource } from './source-commands';

const ok = <T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T => {
  if (!result.ok) {
    throw new Error(JSON.stringify(result.error));
  }
  return result.value;
};

const twoTextLayers = () => {
  const ids = Array.from({ length: 20 }, (_, index) => `id-${index}`);
  const { session, ctx } = createSessionWithProject(ids);
  let next = ok(addSource(session, { type: 'text', name: 'Title', content: 'Hello' }, ctx));
  const sceneId = next.project!.scenes[0]!.id;
  const sourceId = next.project!.sources[0]!.id;
  next = ok(addLayer(next, sceneId, sourceId, undefined, ctx));
  next = ok(addLayer(next, sceneId, sourceId, undefined, ctx));
  const [first, second] = next.project!.scenes[0]!.elements.map((element) => element.id);
  return { session: next, ctx, sceneId, first: first!, second: second! };
};

describe('element effect presets', () => {
  it('saves a preset in the project file, applies it and removes it', () => {
    const { session, ctx, sceneId, first, second } = twoTextLayers();
    const blurred = ok(updateLayer(session, sceneId, first, { effects: [createDefaultEffect('blur', 'fx')] }, ctx));

    const saved = ok(saveElementEffectPreset(blurred, sceneId, first, '  Soft  ', ctx));
    const preset = saved.project!.effectPresets![0]!;
    expect(preset).toMatchObject({ name: 'Soft', effects: [{ type: 'blur' }] });
    const reread = parseProjectFile(serializeProjectFile(saved.project!));
    expect(reread.ok && reread.project.effectPresets).toEqual(saved.project!.effectPresets);

    const applied = ok(applyElementEffectPreset(saved, sceneId, second, preset.id, ctx));
    expect(applied.project!.scenes[0]!.elements[1]!.effects).toMatchObject([{ type: 'blur' }]);

    const removed = ok(removeElementEffectPreset(applied, preset.id, ctx));
    expect(removed.project!.effectPresets).toEqual([]);
  });

  it('applies a built-in one, and refuses what it cannot do', () => {
    const { session, ctx, sceneId, first } = twoTextLayers();

    const applied = ok(applyElementEffectPreset(session, sceneId, first, 'system:glass', ctx));
    expect(applied.project!.scenes[0]!.elements[0]!.effects).toMatchObject([{ type: 'backdrop-blur' }]);

    expect(saveElementEffectPreset(session, sceneId, first, 'Nothing', ctx).ok).toBe(false);
    expect(saveElementEffectPreset(applied, sceneId, first, '   ', ctx).ok).toBe(false);
    expect(removeElementEffectPreset(applied, 'system:glass', ctx).ok).toBe(false);
    expect(applyElementEffectPreset(applied, sceneId, first, 'missing', ctx).ok).toBe(false);
  });

  it('keeps the file of a LUT effect in the project', () => {
    const { session, ctx, sceneId, first } = twoTextLayers();
    const added = ok(
      addAsset(
        session,
        { name: 'warm.cube', type: 'other', location: { kind: 'storageKey', key: 'k' }, availability: 'available' },
        ctx,
      ),
    );
    const assetId = added.project!.assets[0]!.id as AssetId;
    const graded = ok(
      updateLayer(added, sceneId, first, { effects: [createDefaultEffect('lut', 'fx', assetId)] }, ctx),
    );

    expect(removeAsset(graded, assetId, ctx)).toMatchObject({ ok: false, error: { rule: 'asset-in-use' } });
  });
});
