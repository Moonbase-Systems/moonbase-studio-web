/**
 * What a director plugin gets from the stored values, the same way Bridge cleans them
 * (`crates/bridge-director/src/values.rs`): a missing or wrong value takes the default, a number outside its
 * range is clamped, a slider value moves to the grid. The form shows these values, never the raw ones.
 */
import type { DirectorPlugin, PluginField, PluginText } from '../models/bridge/contract.generated';
import type { DirectorPluginSettings, DirectorValue } from '../models/studio.domain';

type SliderField = Extract<PluginField, { type: 'slider' }>;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** The point of the grid `min + k * step` inside `min..max` nearest to `value`. */
export const snapToGrid = (value: number, { min, max, step }: Pick<SliderField, 'min' | 'max' | 'step'>): number => {
  if (!(step > 0)) {
    return clamp(value, min, max);
  }
  let steps = Math.round((clamp(value, min, max) - min) / step);
  if (min + steps * step > max + step * 1e-6) {
    steps -= 1;
  }
  const snapped = min + steps * step;
  // `0.1 * 3` is not `0.3`: cut the noise of the arithmetic off.
  return Math.abs(snapped) < 1e12 ? clamp(Math.round(snapped * 1e9) / 1e9, min, max) : snapped;
};

const finite = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

export const cleanFieldValue = (field: PluginField, stored: unknown): DirectorValue => {
  switch (field.type) {
    case 'toggle':
      return typeof stored === 'boolean' ? stored : field.default;
    case 'slider':
      return snapToGrid(finite(stored) ?? field.default, field);
    case 'number':
      return clamp(finite(stored) ?? field.default, field.min, field.max);
    case 'select':
      return typeof stored === 'string' && field.options.some((option) => option.value === stored)
        ? stored
        : field.default;
  }
};

const KNOWN_TYPES = new Set(['toggle', 'slider', 'number', 'select']);

/** A field type of a later plugin API has no control here. */
export const isKnownField = (field: PluginField): boolean => KNOWN_TYPES.has(field.type);

/** The key of a field in `settings.director.values`: its id, or `toolId.fieldId` inside a tool. */
export const pluginValueKey = (toolId: string | null, fieldId: string): string =>
  toolId === null ? fieldId : `${toolId}.${fieldId}`;

/** Every field Studio can draw with its key, general fields first, as the manifest orders them. */
export const pluginFields = (plugin: Pick<DirectorPlugin, 'fields' | 'tools'>): { key: string; field: PluginField }[] =>
  [
    ...(plugin.fields ?? []).map((field) => ({ key: pluginValueKey(null, field.id), field })),
    ...(plugin.tools ?? []).flatMap((tool) =>
      tool.fields.map((field) => ({ key: pluginValueKey(tool.id, field.id), field })),
    ),
  ].filter(({ field }) => isKnownField(field));

export const cleanPluginValues = (
  plugin: Pick<DirectorPlugin, 'fields' | 'tools'>,
  stored: DirectorPluginSettings | undefined,
): DirectorPluginSettings =>
  Object.fromEntries(pluginFields(plugin).map(({ key, field }) => [key, cleanFieldValue(field, stored?.[key])]));

/** A text of a manifest in the operator's language, then English, then any. Empty without one. */
export const pluginText = (text: PluginText | null | undefined, locale: string): string => {
  if (typeof text === 'string') {
    return text;
  }
  if (!text) {
    return '';
  }
  return text[locale] ?? text[locale.split('-')[0]!] ?? text.en ?? Object.values(text)[0] ?? '';
};

/** "3,0", "−40", " 0.15 " to a number. Empty or not a number gives `null`. */
export const parseDecimal = (raw: string): number | null => {
  const text = raw.trim().replace(',', '.').replace('\u2212', '-');
  if (text === '') {
    return null;
  }
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
};
