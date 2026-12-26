import { describe, expect, it } from 'vitest';

import { createDefaultEffect } from '../models/effects';
import { type ElementEffectPreset, presetFromEffects } from '../models/effects/effect-preset.domain';
import type { AssetId, SourceId } from '../models/ids.domain';
import { presetMenu } from './effect-presets-menu';

const saved = (id: string, ...types: ('chroma-key' | 'blur')[]): ElementEffectPreset => ({
  ...presetFromEffects(
    types.map((type) => createDefaultEffect(type, type)),
    id,
  ),
  id,
});

describe('presetMenu', () => {
  it('lists the built-in presets in their order, then the saved ones', () => {
    const menu = presetMenu('image', [], [saved('mine', 'blur')]);
    expect(menu.builtIn.map((item) => item.id)).toEqual([
      'system:black-and-white',
      'system:sepia',
      'system:duotone',
      'system:glass',
    ]);
    expect(menu.builtIn.every((item) => item.nameKey && !item.disabled)).toBe(true);
    expect(menu.saved).toEqual([{ id: 'mine', name: 'mine', disabled: false }]);
  });

  it('turns off a preset of which the layer takes nothing', () => {
    const presets = [saved('keyed', 'chroma-key'), saved('both', 'chroma-key', 'blur')];
    expect(presetMenu('text', [], presets).saved.map((item) => item.disabled)).toEqual([true, false]);
    expect(presetMenu('image', [], presets).saved.map((item) => item.disabled)).toEqual([false, false]);
    expect(presetMenu('audioVisual', []).builtIn.every((item) => item.disabled)).toBe(true);
  });

  it('saves only what a preset can keep', () => {
    expect(presetMenu('image', []).canSave).toBe(false);
    const own = [
      createDefaultEffect('mask', 'a', 'source-1' as SourceId),
      createDefaultEffect('lut', 'b', 'asset-1' as AssetId),
    ];
    expect(presetMenu('image', own).canSave).toBe(false);
    expect(presetMenu('image', [...own, createDefaultEffect('blur', 'c')]).canSave).toBe(true);
  });
});
