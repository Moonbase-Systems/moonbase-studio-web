import { describe, expect, it } from 'vitest';

import { createDefaultEffect, EFFECT_PIPELINE_ORDER, type ElementEffect } from '../models/effects';
import type { AssetId, SourceId } from '../models/ids.domain';
import {
  addEffect,
  EFFECT_GROUPS,
  effectMenuGroups,
  removeEffect,
  resetEffect,
  setEffectEnabled,
  setEffectParameter,
} from './effect-list';

const sourceId = 'source-1' as SourceId;
const types = (effects: readonly ElementEffect[] | null) => effects?.map((effect) => effect.type);

describe('effectMenuGroups', () => {
  it('lists every effect type once', () => {
    expect([...EFFECT_GROUPS.flatMap((group) => group.types)].sort()).toEqual([...EFFECT_PIPELINE_ORDER].sort());
  });

  it('shows all five groups for a video source', () => {
    const groups = effectMenuGroups('camera', [], true);
    expect(groups.map((group) => group.id)).toEqual(['keying', 'color', 'sharpness', 'shape', 'edge']);
  });

  it('leaves out the types and the groups text does not take', () => {
    const groups = effectMenuGroups('text', [], true);
    expect(groups.map((group) => group.id)).toEqual(['color', 'sharpness', 'edge']);
    expect(groups.flatMap((group) => group.items.map((item) => item.type))).not.toContain('mask');
  });

  it('has nothing for audio', () => {
    expect(effectMenuGroups('audioVisual', [], true)).toEqual([]);
  });

  it('marks what is there already, also when it is off', () => {
    const blur = { ...createDefaultEffect('blur', 'a'), enabled: false };
    const item = effectMenuGroups('image', [blur], true)
      .flatMap((group) => group.items)
      .find((entry) => entry.type === 'blur');
    expect(item?.added).toBe(true);
  });

  it('holds the LUT back while the project has no file of one', () => {
    const lut = (hasLut: boolean) =>
      effectMenuGroups('text', [], true, hasLut)
        .flatMap((group) => group.items)
        .find((entry) => entry.type === 'lut');
    expect(lut(false)?.needsSource).toBe(true);
    expect(lut(true)?.needsSource).toBe(false);
    expect(addEffect('image', [], 'lut', 'a')).toBeNull();
    const assetId = 'asset-1' as AssetId;
    const added = addEffect('image', [], 'lut', 'a', undefined, assetId)!;
    expect(resetEffect(setEffectParameter(added, 'a', 'intensity', 0.2), 'a')).toEqual(added);
  });

  it('holds the mask back while the project has no picture', () => {
    const mask = effectMenuGroups('image', [], false)
      .flatMap((group) => group.items)
      .find((entry) => entry.type === 'mask');
    expect(mask?.needsSource).toBe(true);
  });
});

describe('effect list changes', () => {
  it('adds in pipeline order', () => {
    const effects = [createDefaultEffect('shadow', 'a')];
    expect(types(addEffect('image', effects, 'chroma-key', 'b'))).toEqual(['chroma-key', 'shadow']);
    expect(effects).toHaveLength(1);
  });

  it('adds no second effect of a type and none the element does not take', () => {
    expect(addEffect('image', [createDefaultEffect('blur', 'a')], 'blur', 'b')).toBeNull();
    expect(addEffect('text', [], 'chroma-key', 'b')).toBeNull();
  });

  it('adds a mask only with a picture', () => {
    expect(addEffect('image', [], 'mask', 'a')).toBeNull();
    expect(addEffect('image', [], 'mask', 'a', sourceId)).toEqual([createDefaultEffect('mask', 'a', sourceId)]);
  });

  it('removes one effect', () => {
    const effects = [createDefaultEffect('blur', 'a'), createDefaultEffect('glow', 'b')];
    expect(types(removeEffect(effects, 'a'))).toEqual(['glow']);
  });

  it('resets the settings and keeps the switch', () => {
    const changed = setEffectEnabled(
      setEffectParameter([createDefaultEffect('blur', 'a')], 'a', 'radius', 40),
      'a',
      false,
    );
    expect(resetEffect(changed, 'a')).toEqual([{ ...createDefaultEffect('blur', 'a'), enabled: false }]);
  });

  it('resets a mask and keeps its picture', () => {
    const changed = setEffectParameter([createDefaultEffect('mask', 'a', sourceId)], 'a', 'inverted', true);
    expect(resetEffect(changed, 'a')).toEqual([createDefaultEffect('mask', 'a', sourceId)]);
  });
});
