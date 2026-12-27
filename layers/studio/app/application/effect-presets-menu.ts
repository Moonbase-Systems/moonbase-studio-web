/** What the "Zestawy" menu of the appearance tab offers one layer. */
import { allowedEffectTypesForElement, type ElementEffect } from '../models/effects';
import {
  type ElementEffectPreset,
  presetFromEffects,
  SYSTEM_ELEMENT_EFFECT_PRESETS,
} from '../models/effects/effect-preset.domain';

export type PresetMenuItem = {
  id: string;
  name: string;
  /** The i18n key of a built-in preset's name. */
  nameKey?: string;
  /** The layer takes none of the preset's effects, so applying it would only remove some. */
  disabled: boolean;
};

export type PresetMenu = {
  builtIn: PresetMenuItem[];
  saved: PresetMenuItem[];
  /** The layer has an effect a preset can keep. */
  canSave: boolean;
};

export const presetMenu = (
  elementType: string,
  effects: readonly ElementEffect[],
  saved: readonly ElementEffectPreset[] = [],
): PresetMenu => {
  const allowed = allowedEffectTypesForElement(elementType);
  const unusable = (preset: Pick<ElementEffectPreset, 'effects'>) =>
    !preset.effects.some((effect) => allowed.includes(effect.type));
  return {
    builtIn: SYSTEM_ELEMENT_EFFECT_PRESETS.map((preset) => ({
      id: preset.id,
      name: preset.name,
      nameKey: preset.nameKey,
      disabled: unusable(preset),
    })),
    saved: saved.map((preset) => ({ id: preset.id, name: preset.name, disabled: unusable(preset) })),
    canSave: presetFromEffects(effects, '').effects.length > 0,
  };
};
