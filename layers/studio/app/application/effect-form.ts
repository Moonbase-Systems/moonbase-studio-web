/**
 * The parameter form of every effect type: which fields it has, in what units an operator sees them,
 * and the short line of a collapsed row. Ranges come from `EFFECT_PARAMETER_RANGES`.
 */
import type { ElementEffect, ElementEffectType } from '../models/effects';
import { EFFECT_PARAMETER_RANGES } from '../models/effects/effect-math';
import type { Project } from '../models/project.domain';
import type { ImageSource } from '../models/source.domain';

export type EffectUnit = '%' | 'px' | '°' | '';

type FieldBase = {
  key: string;
  /** Under `studio.properties.appearance.params`. */
  label: string;
  /** The field is left out while this says no. */
  visible?: (parameters: Record<string, unknown>) => boolean;
};

export type EffectNumberField = FieldBase & {
  kind: 'number';
  unit: EffectUnit;
  /** What the operator sees is the stored value times this. */
  scale: number;
  /** In shown units, like `min` and `max`. */
  step: number;
  min: number;
  max: number;
};

export type EffectField =
  | EffectNumberField
  | (FieldBase & { kind: 'color' })
  | (FieldBase & { kind: 'boolean' })
  | (FieldBase & { kind: 'source' })
  /** A file of the project, by asset id. */
  | (FieldBase & { kind: 'asset' })
  /** `fallback` stands for a value the file does not have. */
  | (FieldBase & { kind: 'choice'; options: readonly string[]; fallback: string });

const number = (
  type: ElementEffectType,
  key: string,
  unit: EffectUnit,
  options: { label?: string; scale?: number; step?: number; visible?: FieldBase['visible'] } = {},
): EffectNumberField => {
  const scale = options.scale ?? (unit === '%' ? 100 : 1);
  const [min, max] = (EFFECT_PARAMETER_RANGES[type] as Record<string, readonly [number, number]>)[key]!;
  return {
    kind: 'number',
    key,
    label: options.label ?? key,
    unit,
    scale,
    step: options.step ?? 1,
    min: min * scale,
    max: max * scale,
    visible: options.visible,
  };
};

const color = (key: string, label = 'color'): EffectField => ({ kind: 'color', key, label });

export const EFFECT_FIELDS: Record<ElementEffectType, readonly EffectField[]> = {
  'chroma-key': [
    color('keyColor'),
    { kind: 'choice', key: 'mode', label: 'mode', options: ['chroma', 'color'], fallback: 'chroma' },
    number('chroma-key', 'similarity', '%'),
    number('chroma-key', 'smoothness', '%'),
    number('chroma-key', 'spill', '%', { visible: (parameters) => parameters.mode !== 'color' }),
  ],
  'luma-key': [
    number('luma-key', 'threshold', '%'),
    number('luma-key', 'smoothness', '%'),
    { kind: 'boolean', key: 'inverted', label: 'inverted' },
  ],
  'color-correction': [
    number('color-correction', 'brightness', '%'),
    number('color-correction', 'contrast', '%'),
    number('color-correction', 'saturation', '%'),
    number('color-correction', 'hue', '°'),
    number('color-correction', 'gamma', '', { step: 0.05 }),
    number('color-correction', 'temperature', '%'),
  ],
  lut: [{ kind: 'asset', key: 'assetId', label: 'lutFile' }, number('lut', 'intensity', '%')],
  duotone: [
    color('shadowColor', 'shadowColor'),
    color('highlightColor', 'highlightColor'),
    number('duotone', 'amount', '%', { label: 'mix' }),
  ],
  'backdrop-blur': [number('backdrop-blur', 'radius', 'px')],
  sharpen: [number('sharpen', 'strength', '%')],
  pixelate: [number('pixelate', 'size', 'px', { label: 'blockSize' })],
  blur: [number('blur', 'radius', 'px')],
  vignette: [number('vignette', 'strength', '%'), number('vignette', 'size', '%'), number('vignette', 'softness', '%')],
  feather: [number('feather', 'amount', 'px')],
  mask: [
    { kind: 'source', key: 'sourceId', label: 'maskImage' },
    { kind: 'boolean', key: 'inverted', label: 'inverted' },
    // Only a mask that is not drawn shows it, so the operator can get it back.
    {
      kind: 'choice',
      key: 'mode',
      label: 'mode',
      options: ['alpha', 'luminance'],
      fallback: 'alpha',
      visible: (parameters) => parameters.mode === 'luminance',
    },
  ],
  shadow: [
    color('color'),
    number('shadow', 'offsetX', 'px'),
    number('shadow', 'offsetY', 'px'),
    number('shadow', 'blur', 'px'),
    number('shadow', 'opacity', '%'),
  ],
  glow: [color('color'), number('glow', 'blur', 'px'), number('glow', 'strength', '%'), number('glow', 'opacity', '%')],
  outline: [color('color'), number('outline', 'width', 'px'), number('outline', 'opacity', '%')],
};

const tidy = (value: number): number => Number(value.toFixed(4));

export const effectParameter = (effect: ElementEffect, key: string): unknown =>
  (effect.parameters as Record<string, unknown>)[key];

export const visibleEffectFields = (effect: ElementEffect): EffectField[] =>
  EFFECT_FIELDS[effect.type].filter((field) => field.visible?.(effect.parameters) ?? true);

/** The stored value as the field shows it, on the field's steps. */
export const toShownValue = (field: EffectNumberField, stored: number): number =>
  tidy(Math.round((stored * field.scale) / field.step) * field.step);

export const toStoredValue = (field: EffectNumberField, shown: number): number =>
  tidy(Math.min(field.max, Math.max(field.min, shown)) / field.scale);

export const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** A part of the summary: a value, with a short name when the value alone says nothing. */
export type EffectSummaryPart = { short?: string; value: string };

const withUnit = (field: EffectNumberField, stored: number): string => {
  const shown = toShownValue(field, stored);
  return field.unit === '' ? `${shown}` : `${shown} ${field.unit}`;
};

const signed = (value: number): string => (value > 0 ? `+${value}` : `${value}`.replace('-', '−'));

/** The fields a collapsed row names, by type. Color correction names what was changed instead. */
const SUMMARY_KEYS: Record<Exclude<ElementEffectType, 'color-correction' | 'mask'>, readonly string[]> = {
  'chroma-key': ['keyColor', 'similarity'],
  'luma-key': ['threshold'],
  lut: ['intensity'],
  duotone: ['shadowColor', 'highlightColor'],
  'backdrop-blur': ['radius'],
  sharpen: ['strength'],
  pixelate: ['size'],
  blur: ['radius'],
  vignette: ['strength'],
  feather: ['amount'],
  shadow: ['blur', 'opacity'],
  glow: ['blur', 'opacity'],
  outline: ['width'],
};

/** Empty for a color correction that changes nothing and for a mask, whose picture has a name. */
export const effectSummary = (effect: ElementEffect): EffectSummaryPart[] => {
  if (effect.type === 'mask') {
    return [];
  }
  const fields = EFFECT_FIELDS[effect.type];
  if (effect.type === 'color-correction') {
    return fields
      .flatMap((field) => {
        if (field.kind !== 'number') {
          return [];
        }
        const shown = toShownValue(field, effectParameter(effect, field.key) as number);
        const neutral = field.key === 'gamma' ? 1 : 0;
        if (shown === neutral) {
          return [];
        }
        return [{ short: field.key, value: field.key === 'gamma' ? `${shown}` : signed(shown) }];
      })
      .slice(0, 2);
  }
  return SUMMARY_KEYS[effect.type].map((key) => {
    const field = fields.find((item) => item.key === key)!;
    const stored = effectParameter(effect, key);
    return { value: field.kind === 'number' ? withUnit(field, stored as number) : String(stored) };
  });
};

/** The pictures a mask can take: image sources that have their file. */
export const maskSources = (project: Pick<Project, 'sources' | 'assets'> | null | undefined): ImageSource[] =>
  (project?.sources ?? []).filter((source): source is ImageSource => {
    if (source.type !== 'image') {
      return false;
    }
    const location = project?.assets.find((asset) => asset.id === source.assetId)?.location;
    return !(location?.kind === 'storageKey' && location.key === 'pending/image');
  });
