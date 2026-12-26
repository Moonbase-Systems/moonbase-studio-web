import { describe, expect, it } from 'vitest';

import {
  createDefaultBlurEffect,
  createDefaultColorCorrectionEffect,
  createDefaultEffect,
  createDefaultLumaKeyEffect,
  type ElementEffect,
  type MaskEffect,
} from '../../../models/effects';
import type { SourceId } from '../../../models/ids.domain';
import { planEffects, planStages, selectMask } from './effect-plan';

const mask = (id: string, changes: Partial<MaskEffect['parameters']> = {}, enabled = true): MaskEffect => {
  const effect = createDefaultEffect('mask', id, id as SourceId);
  return { ...effect, enabled, parameters: { ...effect.parameters, ...changes } };
};

const blur = (radius: number): ElementEffect => ({ ...createDefaultBlurEffect('blur'), parameters: { radius } });

describe('selectMask', () => {
  it('takes the first enabled alpha mask and passes over a luminance one', () => {
    const effects = [mask('off', {}, false), mask('luma', { mode: 'luminance' }), mask('alpha'), mask('later')];

    expect(selectMask(effects)?.id).toBe('alpha');
  });

  it('finds nothing among luminance masks', () => {
    expect(selectMask([mask('luma', { mode: 'luminance' })])).toBeUndefined();
  });
});

describe('planEffects', () => {
  it('is null for effects that change nothing', () => {
    const effects = [
      createDefaultColorCorrectionEffect('color'),
      blur(0),
      { ...createDefaultLumaKeyEffect('off'), enabled: false },
      mask('luma', { mode: 'luminance' }),
    ];

    expect(planEffects(effects)).toBeNull();
    expect(planEffects([])).toBeNull();
  });

  it('clamps the numbers and drops an effect with one that is not finite', () => {
    expect(planEffects([blur(500)])?.blur).toBe(200);
    expect(planEffects([blur(Number.NaN)])).toBeNull();
    expect(planEffects([blur(-3)])).toBeNull();
  });

  it('drops a chroma key with an unreadable color', () => {
    const key = createDefaultEffect('chroma-key', 'key');

    expect(planEffects([{ ...key, parameters: { ...key.parameters, keyColor: '#0f0' } }])).toBeNull();
  });

  it('pads by twice the blur, in whole pixels', () => {
    expect(planEffects([blur(4.4)])?.padding).toBe(8);
  });

  it('runs in pipeline order whatever the order of the effects', () => {
    const effects = [mask('m'), blur(2), createDefaultLumaKeyEffect('luma')];

    expect(planStages(planEffects(effects)!)).toEqual(['grade', 'blur', 'shade']);
    expect(planStages(planEffects([...effects].reverse())!)).toEqual(['grade', 'blur', 'shade']);
  });

  it('keeps a last filter for the opacity and blend mode', () => {
    expect(planStages(planEffects([blur(2)])!)).toEqual(['blur', 'shade']);
  });
});
