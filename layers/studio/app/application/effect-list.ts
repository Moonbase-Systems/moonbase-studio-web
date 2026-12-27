/** What the appearance tab does with `effects[]` of a layer. Every change is a new array. */
import {
  allowedEffectTypesForElement,
  canAddEffect,
  createDefaultEffect,
  type ElementEffect,
  type ElementEffectType,
  sortEffectsByPipeline,
} from '../models/effects';
import type { AssetId, SourceId } from '../models/ids.domain';

export type EffectGroupId = 'keying' | 'color' | 'sharpness' | 'shape' | 'edge' | 'background';

/** The add menu, in the order it is shown. */
export const EFFECT_GROUPS: readonly { id: EffectGroupId; types: readonly ElementEffectType[] }[] = [
  { id: 'keying', types: ['chroma-key', 'luma-key'] },
  { id: 'color', types: ['color-correction', 'lut', 'duotone'] },
  { id: 'sharpness', types: ['sharpen', 'pixelate', 'blur'] },
  { id: 'shape', types: ['vignette', 'feather', 'mask'] },
  { id: 'edge', types: ['shadow', 'glow', 'outline'] },
  { id: 'background', types: ['backdrop-blur'] },
];

export type EffectMenuItem = {
  type: ElementEffectType;
  /** The layer has one of this type already. */
  added: boolean;
  /** A mask with no picture to take: it cannot be added. */
  needsSource: boolean;
  /** A LUT while the project has no file of one: adding it asks for a file. */
  picksFile: boolean;
};

export type EffectMenuGroup = { id: EffectGroupId; items: EffectMenuItem[] };

/** Only the types the element takes; a group with none of them is left out. */
export const effectMenuGroups = (
  elementType: string,
  effects: readonly ElementEffect[],
  hasMaskSource: boolean,
  hasLutAsset = false,
): EffectMenuGroup[] => {
  const allowed = allowedEffectTypesForElement(elementType);
  return EFFECT_GROUPS.map((group) => ({
    id: group.id,
    items: group.types
      .filter((type) => allowed.includes(type))
      .map((type) => {
        const added = effects.some((effect) => effect.type === type);
        return {
          type,
          added,
          needsSource: !added && type === 'mask' && !hasMaskSource,
          picksFile: !added && type === 'lut' && !hasLutAsset,
        };
      }),
  })).filter((group) => group.items.length > 0);
};

/** `null` when it cannot be added: not for this element, there already, or a mask or LUT without its file. */
export const addEffect = (
  elementType: string,
  effects: readonly ElementEffect[],
  type: ElementEffectType,
  id: string,
  maskSourceId?: SourceId,
  lutAssetId?: AssetId,
): ElementEffect[] | null => {
  if (!canAddEffect(elementType, effects, type)) {
    return null;
  }
  if (type === 'mask') {
    return maskSourceId ? sortEffectsByPipeline([...effects, createDefaultEffect(type, id, maskSourceId)]) : null;
  }
  if (type === 'lut') {
    return lutAssetId ? sortEffectsByPipeline([...effects, createDefaultEffect(type, id, lutAssetId)]) : null;
  }
  return sortEffectsByPipeline([...effects, createDefaultEffect(type, id)]);
};

export const removeEffect = (effects: readonly ElementEffect[], id: string): ElementEffect[] =>
  effects.filter((effect) => effect.id !== id);

const replaceEffect = (
  effects: readonly ElementEffect[],
  id: string,
  change: (effect: ElementEffect) => ElementEffect,
): ElementEffect[] => effects.map((effect) => (effect.id === id ? change(effect) : effect));

/** The default settings again. A mask keeps its picture and a LUT its file; on stays on and off stays off. */
export const resetEffect = (effects: readonly ElementEffect[], id: string): ElementEffect[] =>
  replaceEffect(effects, id, (effect) => {
    const fresh =
      effect.type === 'mask'
        ? createDefaultEffect(effect.type, effect.id, effect.parameters.sourceId)
        : effect.type === 'lut'
          ? createDefaultEffect(effect.type, effect.id, effect.parameters.assetId)
          : createDefaultEffect(effect.type, effect.id);
    return { ...effect, parameters: fresh.parameters } as ElementEffect;
  });

export const setEffectEnabled = (effects: readonly ElementEffect[], id: string, enabled: boolean): ElementEffect[] =>
  replaceEffect(effects, id, (effect) => ({ ...effect, enabled }));

export const setEffectParameter = (
  effects: readonly ElementEffect[],
  id: string,
  key: string,
  value: string | number | boolean,
): ElementEffect[] =>
  replaceEffect(
    effects,
    id,
    (effect) => ({ ...effect, parameters: { ...effect.parameters, [key]: value } }) as ElementEffect,
  );
