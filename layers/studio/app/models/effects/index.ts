import type { Capabilities } from '../bridge/contract.generated';
import type { AssetId, SourceId } from '../ids.domain';
import { type BackdropBlurEffect, createDefaultBackdropBlurEffect } from './backdrop-blur-effect.domain';
import { type BlurEffect, createDefaultBlurEffect } from './blur-effect.domain';
import { type ChromaKeyEffect, createDefaultChromaKeyEffect } from './chroma-key-effect.domain';
import { type ColorCorrectionEffect, createDefaultColorCorrectionEffect } from './color-correction-effect.domain';
import { createDefaultDuotoneEffect, type DuotoneEffect } from './duotone-effect.domain';
import { createDefaultFeatherEffect, type FeatherEffect } from './feather-effect.domain';
import { createDefaultGlowEffect, type GlowEffect } from './glow-effect.domain';
import { createDefaultLumaKeyEffect, type LumaKeyEffect } from './luma-key-effect.domain';
import { createDefaultLutEffect, type LutEffect } from './lut-effect.domain';
import { createDefaultMaskEffect, type MaskEffect } from './mask-effect.domain';
import { createDefaultOutlineEffect, type OutlineEffect } from './outline-effect.domain';
import { createDefaultPixelateEffect, type PixelateEffect } from './pixelate-effect.domain';
import { createDefaultShadowEffect, type ShadowEffect } from './shadow-effect.domain';
import { createDefaultSharpenEffect, type SharpenEffect } from './sharpen-effect.domain';
import { createDefaultVignetteEffect, type VignetteEffect } from './vignette-effect.domain';

export type ElementEffect =
  | BackdropBlurEffect
  | ChromaKeyEffect
  | LumaKeyEffect
  | ColorCorrectionEffect
  | LutEffect
  | DuotoneEffect
  | SharpenEffect
  | PixelateEffect
  | BlurEffect
  | VignetteEffect
  | FeatherEffect
  | MaskEffect
  | ShadowEffect
  | GlowEffect
  | OutlineEffect;

export type ElementEffectType = ElementEffect['type'];

export type ElementEffectOfType<T extends ElementEffectType> = Extract<ElementEffect, { type: T }>;

export * from './backdrop-blur-effect.domain';
export * from './blur-effect.domain';
export * from './chroma-key-effect.domain';
export * from './color-correction-effect.domain';
export * from './duotone-effect.domain';
export * from './effect-base.domain';
export * from './feather-effect.domain';
export * from './glow-effect.domain';
export * from './luma-key-effect.domain';
export * from './lut-effect.domain';
export * from './mask-effect.domain';
export * from './outline-effect.domain';
export * from './pixelate-effect.domain';
export * from './shadow-effect.domain';
export * from './sharpen-effect.domain';
export * from './vignette-effect.domain';

/**
 * The order both renderers apply effects in, whatever the order in `effects[]`. `backdrop-blur` is
 * listed first: it changes the frame under the element before the element is drawn.
 */
export const EFFECT_PIPELINE_ORDER: readonly ElementEffectType[] = [
  'backdrop-blur',
  'chroma-key',
  'luma-key',
  'color-correction',
  'lut',
  'duotone',
  'sharpen',
  'pixelate',
  'blur',
  'vignette',
  'feather',
  'mask',
  'shadow',
  'glow',
  'outline',
];

/** The types whose default needs nothing but an id: a mask needs a source, a LUT a file. */
export type StandaloneEffectType = Exclude<ElementEffectType, 'mask' | 'lut'>;

const defaultEffectFactories: {
  [T in StandaloneEffectType]: (id: string) => ElementEffectOfType<T>;
} = {
  'backdrop-blur': createDefaultBackdropBlurEffect,
  duotone: createDefaultDuotoneEffect,
  'chroma-key': createDefaultChromaKeyEffect,
  'luma-key': createDefaultLumaKeyEffect,
  'color-correction': createDefaultColorCorrectionEffect,
  sharpen: createDefaultSharpenEffect,
  pixelate: createDefaultPixelateEffect,
  blur: createDefaultBlurEffect,
  vignette: createDefaultVignetteEffect,
  feather: createDefaultFeatherEffect,
  shadow: createDefaultShadowEffect,
  glow: createDefaultGlowEffect,
  outline: createDefaultOutlineEffect,
};

export function createDefaultEffect(type: 'mask', id: string, sourceId: SourceId): MaskEffect;
export function createDefaultEffect(type: 'lut', id: string, assetId: AssetId): LutEffect;
export function createDefaultEffect<T extends StandaloneEffectType>(type: T, id: string): ElementEffectOfType<T>;
export function createDefaultEffect(type: ElementEffectType, id: string, ref?: SourceId | AssetId): ElementEffect {
  if (type === 'mask') {
    return createDefaultMaskEffect(id, ref as SourceId);
  }
  if (type === 'lut') {
    return createDefaultLutEffect(id, ref as AssetId);
  }
  return defaultEffectFactories[type](id);
}

/** The effect of a type that counts: the first enabled one. */
export const liveEffect = <T extends ElementEffectType>(
  effects: readonly ElementEffect[],
  type: T,
): ElementEffectOfType<T> | undefined =>
  effects.find((effect): effect is ElementEffectOfType<T> => effect.type === type && effect.enabled);

/** A new array in pipeline order. Effects of one type keep their order. */
export const sortEffectsByPipeline = (effects: readonly ElementEffect[]): ElementEffect[] =>
  [...effects].sort((a, b) => EFFECT_PIPELINE_ORDER.indexOf(a.type) - EFFECT_PIPELINE_ORDER.indexOf(b.type));

/**
 * What a connected Bridge without `capabilities.effects` draws: blur and a mask that is not inverted.
 * `effectState` knows such a Bridge by this very array, so pass it on, do not copy it.
 */
export const LEGACY_BRIDGE_EFFECTS: readonly string[] = Object.freeze(['blur', 'mask']);

/** The effect types a connected Bridge draws, from `capabilities` of its `bridge.hello`. */
export const bridgeDrawnEffects = (capabilities: Pick<Capabilities, 'effects'>): readonly string[] =>
  capabilities.effects ?? LEGACY_BRIDGE_EFFECTS;

export type ElementEffectState = 'drawn' | 'preview-only' | 'not-drawn' | 'disabled';

/** TEMPORARY: in the model, not drawn by the Pixi preview yet. Remove with the wave B filters. */
export const PIXI_NOT_YET_DRAWN_EFFECTS: readonly ElementEffectType[] = ['lut', 'duotone', 'backdrop-blur'];

/** Whether the Pixi preview draws the effect. */
export const pixiDrawsEffect = (effect: ElementEffect): boolean =>
  effect.enabled &&
  !PIXI_NOT_YET_DRAWN_EFFECTS.includes(effect.type) &&
  !(effect.type === 'mask' && effect.parameters.mode === 'luminance');

/** `bridgeEffects` is `null` while no Bridge is connected. */
export const effectState = (effect: ElementEffect, bridgeEffects: readonly string[] | null): ElementEffectState => {
  if (!effect.enabled) {
    return 'disabled';
  }
  if (!pixiDrawsEffect(effect)) {
    return 'not-drawn';
  }
  if (bridgeEffects === null) {
    return 'drawn';
  }
  const invertedOnLegacy =
    bridgeEffects === LEGACY_BRIDGE_EFFECTS && effect.type === 'mask' && effect.parameters.inverted;
  return bridgeEffects.includes(effect.type) && !invertedOnLegacy ? 'drawn' : 'preview-only';
};

/** Effect types allowed per scene element type (empty = none), in pipeline order. */
export const allowedEffectTypesForElement = (elementType: string): ElementEffectType[] => {
  if (elementType === 'audioVisual') {
    return [];
  }
  if (elementType === 'text' || elementType === 'shape') {
    const notForDrawnShapes: readonly ElementEffectType[] = ['chroma-key', 'luma-key', 'vignette', 'feather', 'mask'];
    return EFFECT_PIPELINE_ORDER.filter((type) => !notForDrawnShapes.includes(type));
  }
  return [...EFFECT_PIPELINE_ORDER];
};

/** Whether an effect of this type can be added: the element takes it and has none yet. */
export const canAddEffect = (
  elementType: string,
  effects: readonly ElementEffect[],
  type: ElementEffectType,
): boolean =>
  allowedEffectTypesForElement(elementType).includes(type) && !effects.some((effect) => effect.type === type);
