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
import type { AssetId } from '../../../models/ids.domain';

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
  /** The table is found by the engine, which also knows when it has arrived. */
  lut: { assetId: AssetId; intensity: number } | null;
  duotone: { shadow: Rgb; highlight: Rgb; amount: number } | null;
};

export type ShadowPlan = { color: Rgb; opacity: number; offsetX: number; offsetY: number; sigma: number };
export type GlowPlan = { color: Rgb; opacity: number; strength: number; sigma: number };
export type OutlinePlan = { color: Rgb; opacity: number; width: number };
/** The effects drawn under the layer, from its alpha. */
export type EdgePlan = { shadow: ShadowPlan | null; glow: GlowPlan | null; outline: OutlinePlan | null };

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
  edges: EdgePlan | null;
  /** How far the layer grows on each side, in output pixels. */
  padding: number;
};

/** One filter of the chain, in the order it runs. */
export type EffectStage = 'grade' | 'sharpen' | 'pixelate' | 'blur' | 'shade' | 'edges';

/** Sigma of a Gaussian per unit of Pixi `BlurFilter` strength (`BlurKernel::gaussian` in Program Output). */
export const SIGMA_PER_STRENGTH = 1.29229;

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

const lutPlan = (effects: readonly ElementEffect[]): GradePlan['lut'] => {
  const parameters = parametersOf(effects, 'lut');
  if (!parameters?.assetId || parameters.intensity === 0) {
    return null;
  }
  return { assetId: parameters.assetId, intensity: parameters.intensity };
};

const duotonePlan = (effects: readonly ElementEffect[]): GradePlan['duotone'] => {
  const parameters = parametersOf(effects, 'duotone');
  const shadow = parameters && parseHexColor(parameters.shadowColor);
  const highlight = parameters && parseHexColor(parameters.highlightColor);
  if (!parameters || !shadow || !highlight || parameters.amount === 0) {
    return null;
  }
  return { shadow, highlight, amount: parameters.amount };
};

const shadowPlan = (effects: readonly ElementEffect[]): ShadowPlan | null => {
  const parameters = parametersOf(effects, 'shadow');
  const color = parameters && parseHexColor(parameters.color);
  if (!parameters || !color || parameters.opacity === 0) {
    return null;
  }
  const { opacity, offsetX, offsetY, blur } = parameters;
  return { color, opacity, offsetX, offsetY, sigma: blur };
};

const glowPlan = (effects: readonly ElementEffect[]): GlowPlan | null => {
  const parameters = parametersOf(effects, 'glow');
  const color = parameters && parseHexColor(parameters.color);
  if (!parameters || !color || parameters.opacity === 0 || parameters.strength === 0) {
    return null;
  }
  const { opacity, strength, blur } = parameters;
  return { color, opacity, strength, sigma: blur };
};

const outlinePlan = (effects: readonly ElementEffect[]): OutlinePlan | null => {
  const parameters = parametersOf(effects, 'outline');
  const color = parameters && parseHexColor(parameters.color);
  if (!parameters || !color || parameters.opacity === 0 || parameters.width === 0) {
    return null;
  }
  const { opacity, width } = parameters;
  return { color, opacity, width };
};

/** How far the furthest edge effect reaches from the alpha it is drawn from. */
const edgeReach = ({ shadow, glow, outline }: EdgePlan): number =>
  Math.ceil(
    Math.max(
      shadow ? 2 * shadow.sigma + Math.max(Math.abs(shadow.offsetX), Math.abs(shadow.offsetY)) : 0,
      glow ? 2 * glow.sigma : 0,
      outline?.width ?? 0,
    ),
  );

/** `null` when the element is drawn as if it had no effects. */
export const planEffects = (effects: readonly ElementEffect[]): EffectPlan | null => {
  const chroma = chromaPlan(effects);
  const luma = lumaPlan(effects);
  const color = colorPlan(effects);
  const lut = lutPlan(effects);
  const duotone = duotonePlan(effects);
  const radius = parametersOf(effects, 'blur')?.radius ?? 0;
  const sharpen = parametersOf(effects, 'sharpen')?.strength ?? 0;
  // A block of one pixel is the pixel.
  const pixelate = Math.round(parametersOf(effects, 'pixelate')?.size ?? 1);
  const vignette = parametersOf(effects, 'vignette');
  const feather = parametersOf(effects, 'feather')?.amount ?? 0;
  const shadow = shadowPlan(effects);
  const glow = glowPlan(effects);
  const outline = outlinePlan(effects);
  const edges = shadow || glow || outline ? { shadow, glow, outline } : null;
  const plan: EffectPlan = {
    grade: chroma || luma || color || lut || duotone ? { chroma, luma, color, lut, duotone } : null,
    sharpen: sharpen > 0 ? sharpen : null,
    pixelate: pixelate > 1 ? pixelate : null,
    vignette:
      vignette && vignette.strength > 0
        ? { strength: vignette.strength, size: vignette.size, softness: vignette.softness }
        : null,
    feather: feather > 0 ? feather : null,
    blur: radius > 0 ? radius : null,
    mask: selectMask(effects)?.parameters ?? null,
    edges,
    // The blur feeds the edge effects, so the two add up. Pixi's `BlurFilter` pads by twice its
    // strength, cut to whole pixels.
    padding: Math.floor(radius * 2) + (edges ? edgeReach(edges) : 0),
  };
  const { padding: _, ...every } = plan;
  const steps = Object.values(every);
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
  // Without edge effects the shade filter is last, and always there for the opacity and blend mode.
  if (!plan.edges || plan.vignette || plan.feather !== null || plan.mask) {
    stages.push('shade');
  }
  if (plan.edges) {
    stages.push('edges');
  }
  return stages;
};
