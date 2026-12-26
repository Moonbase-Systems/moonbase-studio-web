/**
 * Saved sets of element effects (`element-effects.md`, wave B "Presets"). Studio only: a preset is
 * copied onto an element, and Bridge sees nothing but the element's effects.
 */
import { allowedEffectTypesForElement, createDefaultEffect, type ElementEffect, sortEffectsByPipeline } from './index';

export const ELEMENT_EFFECT_PRESET_FORMAT_VERSION = 1;

/** A mask and a LUT point at a source or a file of one project, so a preset leaves them out. */
type PresetEffect = Exclude<ElementEffect, { type: 'mask' | 'lut' }>;

/** An effect without its id. */
export type ElementEffectTemplate = PresetEffect extends infer E
  ? E extends PresetEffect
    ? Omit<E, 'id'>
    : never
  : never;

export type ElementEffectPreset = {
  id: string;
  formatVersion: typeof ELEMENT_EFFECT_PRESET_FORMAT_VERSION;
  name: string;
  effects: ElementEffectTemplate[];
};

export type SystemElementEffectPreset = ElementEffectPreset & {
  /** The i18n key of the name the operator sees. */
  nameKey: string;
};

const isOwn = (effect: ElementEffect): effect is Extract<ElementEffect, { type: 'mask' | 'lut' }> =>
  effect.type === 'mask' || effect.type === 'lut';

const templateOf = ({ id: _, ...template }: PresetEffect): ElementEffectTemplate =>
  structuredClone(template) as ElementEffectTemplate;

/** What a preset saves of an element's effects. The caller gives it an id. */
export const presetFromEffects = (
  effects: readonly ElementEffect[],
  name: string,
): Omit<ElementEffectPreset, 'id'> => ({
  formatVersion: ELEMENT_EFFECT_PRESET_FORMAT_VERSION,
  name,
  effects: sortEffectsByPipeline(effects)
    .filter((effect): effect is PresetEffect => !isOwn(effect))
    .map(templateOf),
});

/**
 * The element's effects after a preset: the preset's, without the types the element may not take,
 * and the element's own mask and LUT.
 */
export const applyPreset = (
  elementType: string,
  currentEffects: readonly ElementEffect[],
  preset: Pick<ElementEffectPreset, 'effects'>,
  newId: () => string,
): ElementEffect[] => {
  const allowed = allowedEffectTypesForElement(elementType);
  const fromPreset = preset.effects
    .filter((template) => allowed.includes(template.type))
    .map((template) => ({ ...structuredClone(template), id: newId() }) as ElementEffect);
  return sortEffectsByPipeline([...fromPreset, ...currentEffects.filter(isOwn)]);
};

const system = (id: string, name: string, nameKey: string, effect: PresetEffect): SystemElementEffectPreset => ({
  id: `system:${id}`,
  formatVersion: ELEMENT_EFFECT_PRESET_FORMAT_VERSION,
  name,
  nameKey: `studio.properties.appearance.presets.${nameKey}`,
  effects: [templateOf(effect)],
});

const colorCorrection = createDefaultEffect('color-correction', '');
const sepia = createDefaultEffect('duotone', '');

export const SYSTEM_ELEMENT_EFFECT_PRESETS: readonly SystemElementEffectPreset[] = [
  system('black-and-white', 'Black and white', 'blackAndWhite', {
    ...colorCorrection,
    parameters: { ...colorCorrection.parameters, saturation: -1 },
  }),
  system('sepia', 'Sepia', 'sepia', {
    ...sepia,
    parameters: { ...sepia.parameters, shadowColor: '#2b1a0e', highlightColor: '#f5e6c8' },
  }),
  system('duotone', 'Duotone', 'duotone', createDefaultEffect('duotone', '')),
  system('glass', 'Glass', 'glass', createDefaultEffect('backdrop-blur', '')),
];
