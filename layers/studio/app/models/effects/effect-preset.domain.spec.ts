import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { elementEffectPresetSchema } from '../../schemas/effects/element-effects.schema';
import type { AssetId, SourceId } from '../ids.domain';
import { applyPreset, presetFromEffects, SYSTEM_ELEMENT_EFFECT_PRESETS } from './effect-preset.domain';
import { createDefaultEffect, type ElementEffect } from './index';

const mask = createDefaultEffect('mask', 'own-mask', 'source-1' as SourceId);
const lut = createDefaultEffect('lut', 'own-lut', 'asset-1' as AssetId);
const blur = { ...createDefaultEffect('blur', 'blur'), enabled: false };
const feather = createDefaultEffect('feather', 'feather');

let count = 0;
const newId = () => `new-${(count += 1)}`;

describe('presetFromEffects', () => {
  it('keeps every effect with its state, without ids, mask and LUT', () => {
    const preset = presetFromEffects([mask, feather, lut, blur], 'Soft');

    expect(preset).toMatchObject({ formatVersion: 1, name: 'Soft' });
    expect(preset.effects).toEqual([
      { type: 'blur', name: 'Blur', enabled: false, parameters: { radius: 4 } },
      { type: 'feather', name: 'Feather', enabled: true, parameters: { amount: 24 } },
    ]);
    expect(preset.effects[0]!.parameters).not.toBe(blur.parameters);
  });
});

describe('applyPreset', () => {
  const current: ElementEffect[] = [createDefaultEffect('glow', 'old-glow'), mask, lut];

  it("replaces the effects and keeps the element's mask and LUT", () => {
    const next = applyPreset('camera', current, presetFromEffects([blur, feather], 'Soft'), newId);

    expect(next.map((effect) => effect.type)).toEqual(['lut', 'blur', 'feather', 'mask']);
    expect(next[0]).toBe(lut);
    expect(next[3]).toBe(mask);
    expect(next[1]!.id).toMatch(/^new-/);
    expect(next[1]!.enabled).toBe(false);
  });

  it('drops what the element may not take', () => {
    const preset = presetFromEffects([blur, feather], 'Soft');

    expect(applyPreset('text', [], preset, newId).map((effect) => effect.type)).toEqual(['blur']);
    expect(applyPreset('audioVisual', [], preset, newId)).toEqual([]);
  });
});

describe('built-in presets', () => {
  it('are the four of the spec', () => {
    expect(SYSTEM_ELEMENT_EFFECT_PRESETS.map((preset) => preset.id)).toEqual([
      'system:black-and-white',
      'system:sepia',
      'system:duotone',
      'system:glass',
    ]);
    expect(SYSTEM_ELEMENT_EFFECT_PRESETS.map((preset) => preset.effects)).toMatchObject([
      [{ type: 'color-correction', parameters: { saturation: -1, contrast: 0 } }],
      [{ type: 'duotone', parameters: { shadowColor: '#2b1a0e', highlightColor: '#f5e6c8', amount: 1 } }],
      [{ type: 'duotone', parameters: { shadowColor: '#1b1464', highlightColor: '#ffd166' } }],
      [{ type: 'backdrop-blur', parameters: { radius: 24 } }],
    ]);
  });

  it('pass the schema and have a name in both languages', () => {
    for (const preset of SYSTEM_ELEMENT_EFFECT_PRESETS) {
      expect(elementEffectPresetSchema.safeParse(preset).success, preset.id).toBe(true);
      for (const language of ['pl', 'en']) {
        const file = resolve(__dirname, '../../../../../i18n/locales', language, 'studio.json');
        const texts = JSON.parse(readFileSync(file, 'utf8')).studio;
        const key = preset.nameKey.split('.').slice(1);
        expect(
          key.reduce((node, part) => node?.[part], texts),
          `${language} ${preset.id}`,
        ).toBeTruthy();
      }
    }
  });
});
