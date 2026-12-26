import { describe, expect, it } from 'vitest';

import { elementEffectSchema } from '../../schemas/effects/element-effects.schema';
import type { AssetId, SourceId } from '../ids.domain';
import {
  allowedEffectTypesForElement,
  bridgeDrawnEffects,
  canAddEffect,
  createDefaultEffect,
  EFFECT_PIPELINE_ORDER,
  effectState,
  type ElementEffect,
  LEGACY_BRIDGE_EFFECTS,
  liveEffect,
  PIXI_NOT_YET_DRAWN_EFFECTS,
  pixiDrawsEffect,
  sortEffectsByPipeline,
} from './index';

const sourceId = 'source-1' as SourceId;
const mask = createDefaultEffect('mask', 'mask-1', sourceId);
const inverted: ElementEffect = { ...mask, parameters: { ...mask.parameters, inverted: true } };
const luminance: ElementEffect = { ...mask, parameters: { ...mask.parameters, mode: 'luminance' } };
const blur = createDefaultEffect('blur', 'blur-1');
const glow = createDefaultEffect('glow', 'glow-1');

const lut = createDefaultEffect('lut', 'lut-default', 'asset-1' as AssetId);
const every = EFFECT_PIPELINE_ORDER.map((type) =>
  type === 'mask' ? mask : type === 'lut' ? lut : createDefaultEffect(type, `${type}-default`),
);

describe('element effects', () => {
  it('has a default of every type that the project file takes', () => {
    expect(every.map((effect) => effect.type)).toEqual(EFFECT_PIPELINE_ORDER);
    for (const effect of every) {
      expect(elementEffectSchema.parse(effect)).toEqual(effect);
    }
  });

  it('reads a chroma key with and without a mode', () => {
    const chroma = createDefaultEffect('chroma-key', 'chroma-1');
    expect(chroma.parameters.mode).toBeUndefined();
    const withMode = { ...chroma, parameters: { ...chroma.parameters, mode: 'color' as const } };
    expect(elementEffectSchema.parse(withMode)).toEqual(withMode);
  });

  it('counts the first enabled effect of a type', () => {
    const off = { ...blur, id: 'off', enabled: false };
    const second = { ...blur, id: 'second' };
    expect(liveEffect([off, second, blur], 'blur')?.id).toBe('second');
    expect(liveEffect([off], 'blur')).toBeUndefined();
  });

  it('sorts into pipeline order without changing the list', () => {
    const second = { ...blur, id: 'second' };
    const list = [glow, blur, second, mask];
    expect(sortEffectsByPipeline(list).map((effect) => effect.id)).toEqual(['blur-1', 'second', 'mask-1', 'glow-1']);
    expect(list[0]).toBe(glow);
  });

  it('adds one effect of a type, to elements that take it', () => {
    expect(canAddEffect('camera', [], 'mask')).toBe(true);
    expect(canAddEffect('text', [], 'mask')).toBe(false);
    expect(canAddEffect('text', [], 'lut')).toBe(true);
    expect(canAddEffect('shape', [], 'duotone')).toBe(true);
    expect(canAddEffect('text', [], 'backdrop-blur')).toBe(true);
    expect(canAddEffect('audioVisual', [], 'blur')).toBe(false);
    expect(canAddEffect('camera', [{ ...blur, enabled: false }], 'blur')).toBe(false);
    expect(allowedEffectTypesForElement('image')).toEqual(EFFECT_PIPELINE_ORDER);
  });
});

describe('who draws an effect', () => {
  const legacy = bridgeDrawnEffects({});

  it('says a type the preview cannot draw yet is not drawn', () => {
    for (const effect of every.filter((item) => PIXI_NOT_YET_DRAWN_EFFECTS.includes(item.type))) {
      expect(pixiDrawsEffect(effect), effect.type).toBe(false);
      expect(effectState(effect, null), effect.type).toBe('not-drawn');
    }
  });

  it('takes the list of a Bridge, or blur and mask without one', () => {
    expect(legacy).toBe(LEGACY_BRIDGE_EFFECTS);
    expect(bridgeDrawnEffects({ effects: ['blur', 'glow'] })).toEqual(['blur', 'glow']);
  });

  it('draws in the preview alone while no Bridge is connected', () => {
    expect(effectState(glow, null)).toBe('drawn');
    expect(effectState(inverted, null)).toBe('drawn');
  });

  it('marks what the connected Bridge does not draw', () => {
    expect(effectState(blur, legacy)).toBe('drawn');
    expect(effectState(mask, legacy)).toBe('drawn');
    expect(effectState(inverted, legacy)).toBe('preview-only');
    expect(effectState(glow, legacy)).toBe('preview-only');
    expect(effectState(inverted, bridgeDrawnEffects({ effects: ['blur', 'mask'] }))).toBe('drawn');
  });

  it('draws no luminance mask and no disabled effect', () => {
    expect(effectState(luminance, null)).toBe('not-drawn');
    expect(effectState(luminance, ['mask'])).toBe('not-drawn');
    expect(pixiDrawsEffect(luminance)).toBe(false);
    expect(effectState({ ...blur, enabled: false }, null)).toBe('disabled');
    expect(pixiDrawsEffect(inverted)).toBe(true);
  });
});
