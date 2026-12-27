import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { createDefaultEffect, EFFECT_PIPELINE_ORDER, type ElementEffect } from '../models/effects';
import { EFFECT_PARAMETER_RANGES } from '../models/effects/effect-math';
import type { AssetId, SourceId } from '../models/ids.domain';
import type { Project } from '../models/project.domain';
import {
  EFFECT_FIELDS,
  type EffectNumberField,
  effectSummary,
  maskSources,
  toShownValue,
  toStoredValue,
  visibleEffectFields,
} from './effect-form';

const defaults: ElementEffect[] = EFFECT_PIPELINE_ORDER.map((type) =>
  type === 'mask'
    ? createDefaultEffect(type, type, 'source-1' as SourceId)
    : type === 'lut'
      ? createDefaultEffect(type, type, 'asset-1' as AssetId)
      : createDefaultEffect(type, type),
);
const field = (type: ElementEffect['type'], key: string) =>
  EFFECT_FIELDS[type].find((item) => item.key === key) as EffectNumberField;
const keys = (effect: ElementEffect) => visibleEffectFields(effect).map((item) => item.key);

describe('effect fields', () => {
  it('has a field for every parameter of every type', () => {
    for (const effect of defaults) {
      // `mode` of a chroma key is optional, so the default has none.
      const parameters = [...Object.keys(effect.parameters), ...(effect.type === 'chroma-key' ? ['mode'] : [])];
      expect(EFFECT_FIELDS[effect.type].map((item) => item.key).sort(), effect.type).toEqual(parameters.sort());
    }
  });

  it('gives the LUT a file field and duotone two colors', () => {
    const kinds = (type: ElementEffect['type']) => EFFECT_FIELDS[type].map((item) => [item.key, item.kind]);
    expect(kinds('lut')).toEqual([
      ['assetId', 'asset'],
      ['intensity', 'number'],
    ]);
    expect(kinds('duotone')).toEqual([
      ['shadowColor', 'color'],
      ['highlightColor', 'color'],
      ['amount', 'number'],
    ]);
    expect(kinds('backdrop-blur')).toEqual([['radius', 'number']]);
  });

  it('takes the ranges of the model, in shown units', () => {
    for (const type of EFFECT_PIPELINE_ORDER) {
      const numbers = EFFECT_FIELDS[type].filter((item): item is EffectNumberField => item.kind === 'number');
      const ranges = Object.fromEntries(
        numbers.map((item) => [item.key, [item.min / item.scale, item.max / item.scale]]),
      );
      expect(ranges, type).toEqual(EFFECT_PARAMETER_RANGES[type]);
    }
  });

  it('has a Polish and an English text for every label and choice', () => {
    for (const language of ['pl', 'en']) {
      const file = resolve(__dirname, '../../../../i18n/locales', language, 'studio.json');
      const json = JSON.parse(readFileSync(file, 'utf8'));
      const texts = (json.studio ?? json).properties.appearance;
      for (const item of Object.values(EFFECT_FIELDS).flat()) {
        expect(texts.params[item.label], `${language} ${item.label}`).toBeTruthy();
        if (item.kind === 'choice') {
          for (const option of item.options) {
            expect(texts.choices[option], `${language} ${option}`).toBeTruthy();
          }
        }
      }
      for (const item of EFFECT_FIELDS['color-correction']) {
        expect(texts.short[item.key], `${language} ${item.key}`).toBeTruthy();
      }
    }
  });

  it('shows 0..1 values as percent and the rest as they are', () => {
    expect(toShownValue(field('chroma-key', 'similarity'), 0.4)).toBe(40);
    expect(toStoredValue(field('chroma-key', 'similarity'), 40)).toBe(0.4);
    expect(toShownValue(field('color-correction', 'brightness'), -0.12)).toBe(-12);
    expect(toShownValue(field('color-correction', 'hue'), -90)).toBe(-90);
    expect(toShownValue(field('color-correction', 'gamma'), 1.15)).toBe(1.15);
    expect(toStoredValue(field('blur', 'radius'), 12)).toBe(12);
  });

  it('keeps a typed value in the range', () => {
    expect(toStoredValue(field('outline', 'width'), 90)).toBe(32);
    expect(toStoredValue(field('pixelate', 'size'), 0)).toBe(1);
  });

  it('hides the spill in the color mode', () => {
    const effect = createDefaultEffect('chroma-key', 'a');
    expect(keys(effect)).toContain('spill');
    expect(keys({ ...effect, parameters: { ...effect.parameters, mode: 'color' } })).not.toContain('spill');
  });

  it('shows the mode of a mask only when it is one that is not drawn', () => {
    const effect = createDefaultEffect('mask', 'a', 'source-1' as SourceId);
    expect(keys(effect)).not.toContain('mode');
    expect(keys({ ...effect, parameters: { ...effect.parameters, mode: 'luminance' } })).toContain('mode');
  });
});

describe('effectSummary', () => {
  it('says the values with their units', () => {
    expect(effectSummary(createDefaultEffect('blur', 'a'))).toEqual([{ value: '4 px' }]);
    expect(effectSummary(createDefaultEffect('chroma-key', 'a'))).toEqual([{ value: '#00ff00' }, { value: '40 %' }]);
  });

  it('names what a color correction changes, two at most', () => {
    const effect = createDefaultEffect('color-correction', 'a');
    expect(effectSummary(effect)).toEqual([]);
    Object.assign(effect.parameters, { brightness: 0.08, saturation: -0.12, hue: 30 });
    expect(effectSummary(effect)).toEqual([
      { short: 'brightness', value: '+8' },
      { short: 'saturation', value: '−12' },
    ]);
  });
});

describe('maskSources', () => {
  it('lists the image sources that have a file', () => {
    const project = {
      sources: [
        { id: 's1', type: 'image', assetId: 'a1', name: 'mask' },
        { id: 's2', type: 'image', assetId: 'a2', name: 'empty' },
        { id: 's3', type: 'camera', name: 'camera' },
      ],
      assets: [
        { id: 'a1', location: { kind: 'storageKey', key: 'local/1' } },
        { id: 'a2', location: { kind: 'storageKey', key: 'pending/image' } },
      ],
    } as unknown as Project;
    expect(maskSources(project).map((source) => source.name)).toEqual(['mask']);
  });
});
