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

  it('adds the paddings of a blur and of the furthest edge effect', () => {
    const shadow = createDefaultEffect('shadow', 's');
    const outline = createDefaultEffect('outline', 'o');
    const effects = [
      blur(4),
      { ...shadow, parameters: { ...shadow.parameters, blur: 3, offsetX: -10, offsetY: 2 } },
      { ...outline, parameters: { ...outline.parameters, width: 30 } },
    ];

    expect(planEffects(effects)?.padding).toBe(8 + 30);
    expect(planEffects(effects.slice(0, 2))?.padding).toBe(8 + 16);
    expect(planEffects([createDefaultEffect('glow', 'g')])?.padding).toBe(24);
  });

  it('drops an edge effect that would draw nothing', () => {
    const shadow = createDefaultEffect('shadow', 's');
    const glow = createDefaultEffect('glow', 'g');
    const outline = createDefaultEffect('outline', 'o');

    expect(
      planEffects([
        { ...shadow, parameters: { ...shadow.parameters, opacity: 0 } },
        { ...glow, parameters: { ...glow.parameters, strength: 0 } },
        { ...outline, parameters: { ...outline.parameters, color: 'red' } },
      ]),
    ).toBeNull();
  });

  it('leaves the opacity to the edge effects, the last filter', () => {
    const shadow = createDefaultEffect('shadow', 's');

    expect(planStages(planEffects([shadow])!)).toEqual(['edges']);
    expect(planStages(planEffects([shadow, mask('m'), blur(1)])!)).toEqual(['blur', 'shade', 'edges']);
  });

  it('runs in pipeline order whatever the order of the effects', () => {
    const effects = [mask('m'), blur(2), createDefaultLumaKeyEffect('luma')];

    expect(planStages(planEffects(effects)!)).toEqual(['grade', 'blur', 'shade']);
    expect(planStages(planEffects([...effects].reverse())!)).toEqual(['grade', 'blur', 'shade']);
  });

  it('puts every step of the pipeline in its place', () => {
    const effects = (['feather', 'vignette', 'blur', 'pixelate', 'sharpen'] as const).map((type) =>
      createDefaultEffect(type, type),
    );
    const plan = planEffects([...effects, createDefaultLumaKeyEffect('luma')])!;

    expect(planStages(plan)).toEqual(['grade', 'sharpen', 'pixelate', 'blur', 'shade']);
    expect(plan.feather).toBe(24);
    expect(plan.vignette).toEqual({ strength: 0.5, size: 0.5, softness: 0.5 });
  });

  it('rounds the pixelate block and drops one of a single pixel', () => {
    const pixelate = (size: number): ElementEffect => ({
      ...createDefaultEffect('pixelate', 'p'),
      parameters: { size },
    });

    expect(planEffects([pixelate(7.5)])?.pixelate).toBe(8);
    expect(planEffects([pixelate(1.4)])).toBeNull();
    expect(planEffects([pixelate(1000)])?.pixelate).toBe(256);
  });

  it('puts duotone into the color step and drops an amount of 0', () => {
    const duotone = createDefaultEffect('duotone', 'd');

    const plan = planEffects([duotone])!;
    expect(planStages(plan)).toEqual(['grade', 'shade']);
    expect(plan.grade?.duotone?.shadow).toEqual([27 / 255, 20 / 255, 100 / 255]);
    expect(planEffects([{ ...duotone, parameters: { ...duotone.parameters, amount: 0 } }])).toBeNull();
    expect(planEffects([{ ...duotone, parameters: { ...duotone.parameters, shadowColor: 'navy' } }])).toBeNull();
  });

  it('keeps a last filter for the opacity and blend mode', () => {
    expect(planStages(planEffects([blur(2)])!)).toEqual(['blur', 'shade']);
  });
});
