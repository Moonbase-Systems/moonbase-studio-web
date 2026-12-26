/**
 * What an element's effects ask the preview to draw: the numbers of each step of the pipeline in
 * `element-effects.md`, clamped, in output pixels. A step that would change nothing is left out, as
 * Program Output does (`live_effects` in `bridge-render`).
 */
import { type ElementEffect, type ElementEffectType, liveEffect, type MaskEffect } from '../../../models/effects';
import {
  clampedEffectParameters,
  hueRotationMatrix,
  parseHexColor,
  type Rgb,
} from '../../../models/effects/effect-math';

export type GradePlan = {
  /** Mode: 0 off, 1 `chroma`, 2 `color`. */
  chroma: { mode: 1 | 2; key: Rgb; similarity: number; smoothness: number; spill: number } | null;
  luma: { threshold: number; smoothness: number; inverted: boolean } | null;
  color: {
    brightness: number;
    contrast: number;
    saturation: number;
    temperature: number;
    gamma: number;
    hue: readonly [Rgb, Rgb, Rgb];
  } | null;
};

export type EffectPlan = {
  grade: GradePlan | null;
  sharpen: number | null;
  /** Side of a block in whole output pixels, at least 2. */
  pixelate: number | null;
  /** `BlurFilter` strength in output pixels. */
  blur: number | null;
  vignette: { strength: number; size: number; softness: number } | null;
  /** Width of the soft edge in box pixels. */
  feather: number | null;
  mask: MaskEffect['parameters'] | null;
  /** How far the layer grows on each side, in output pixels. */
  padding: number;
};

/** One filter of the chain, in the order it runs. */
export type EffectStage = 'grade' | 'sharpen' | 'pixelate' | 'blur' | 'shade';

/** The mask that counts: the first enabled one in `alpha` mode. A `luminance` mask is passed over. */
export const selectMask = (effects: readonly ElementEffect[]): MaskEffect | undefined =>
  effects.find(
    (effect): effect is MaskEffect => effect.type === 'mask' && effect.enabled && effect.parameters.mode === 'alpha',
  );

type NumericType = Exclude<ElementEffectType, 'mask'>;
type ParametersFor<T extends NumericType> = Extract<ElementEffect, { type: T; parameters: object }>['parameters'];

/** The clamped parameters of the effect of a type that counts, `null` when there is none. */
const parametersOf = <T extends NumericType>(effects: readonly ElementEffect[], type: T): ParametersFor<T> | null => {
  const effect = liveEffect(effects, type) as { parameters: ParametersFor<T> } | undefined;
  return effect ? clampedEffectParameters<ParametersFor<T>>(type, effect.parameters) : null;
};

const chromaPlan = (effects: readonly ElementEffect[]): GradePlan['chroma'] => {
  const parameters = parametersOf(effects, 'chroma-key');
  const key = parameters && parseHexColor(parameters.keyColor);
  if (!parameters || !key) {
    return null;
  }
  const { similarity, smoothness, spill } = parameters;
  return { mode: parameters.mode === 'color' ? 2 : 1, key, similarity, smoothness, spill };
};

const lumaPlan = (effects: readonly ElementEffect[]): GradePlan['luma'] => {
  const parameters = parametersOf(effects, 'luma-key');
  if (!parameters) {
    return null;
  }
  const { threshold, smoothness, inverted } = parameters;
  return { threshold, smoothness, inverted };
};

const colorPlan = (effects: readonly ElementEffect[]): GradePlan['color'] => {
  const parameters = parametersOf(effects, 'color-correction');
  if (!parameters) {
    return null;
  }
  const { brightness, contrast, saturation, temperature, gamma, hue } = parameters;
  if (brightness === 0 && contrast === 0 && saturation === 0 && temperature === 0 && gamma === 1 && hue === 0) {
    return null;
  }
  return { brightness, contrast, saturation, temperature, gamma, hue: hueRotationMatrix(hue) };
};

/** `null` when the element is drawn as if it had no effects. */
export const planEffects = (effects: readonly ElementEffect[]): EffectPlan | null => {
  const chroma = chromaPlan(effects);
  const luma = lumaPlan(effects);
  const color = colorPlan(effects);
  const radius = parametersOf(effects, 'blur')?.radius ?? 0;
  const sharpen = parametersOf(effects, 'sharpen')?.strength ?? 0;
  // A block of one pixel is the pixel.
  const pixelate = Math.round(parametersOf(effects, 'pixelate')?.size ?? 1);
  const vignette = parametersOf(effects, 'vignette');
  const feather = parametersOf(effects, 'feather')?.amount ?? 0;
  const plan: EffectPlan = {
    grade: chroma || luma || color ? { chroma, luma, color } : null,
    sharpen: sharpen > 0 ? sharpen : null,
    pixelate: pixelate > 1 ? pixelate : null,
    vignette:
      vignette && vignette.strength > 0
        ? { strength: vignette.strength, size: vignette.size, softness: vignette.softness }
        : null,
    feather: feather > 0 ? feather : null,
    blur: radius > 0 ? radius : null,
    mask: selectMask(effects)?.parameters ?? null,
    // Pixi's `BlurFilter` pads by twice its strength, cut to whole pixels.
    padding: Math.floor(radius * 2),
  };
  const steps = [plan.grade, plan.sharpen, plan.pixelate, plan.blur, plan.vignette, plan.feather, plan.mask];
  return steps.some((step) => step !== null) ? plan : null;
};

/** The filters a plan needs. The last one also applies the element's opacity and blend mode. */
export const planStages = (plan: EffectPlan): EffectStage[] => {
  const stages: EffectStage[] = [];
  if (plan.grade) {
    stages.push('grade');
  }
  if (plan.sharpen !== null) {
    stages.push('sharpen');
  }
  if (plan.pixelate !== null) {
    stages.push('pixelate');
  }
  if (plan.blur !== null) {
    stages.push('blur');
  }
  stages.push('shade');
  return stages;
};
