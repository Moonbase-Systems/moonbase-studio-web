import { z } from 'zod';

import { ELEMENT_EFFECT_PRESET_FORMAT_VERSION } from '../../models/effects/effect-preset.domain';

const idSchema = z.string().min(1);

const elementEffectBaseFields = {
  id: idSchema,
  name: z.string().min(1).max(128),
  enabled: z.boolean(),
};

export const chromaKeyEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('chroma-key'),
  parameters: z.object({
    keyColor: z.string().min(1),
    similarity: z.number().min(0).max(1),
    smoothness: z.number().min(0).max(1),
    spill: z.number().min(0).max(1),
    mode: z.enum(['chroma', 'color']).optional(),
  }),
});

export const colorCorrectionEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('color-correction'),
  parameters: z.object({
    brightness: z.number().min(-1).max(1),
    contrast: z.number().min(-1).max(1),
    saturation: z.number().min(-1).max(1),
    hue: z.number().min(-180).max(180),
    gamma: z.number().min(0.1).max(3),
    temperature: z.number().min(-1).max(1),
  }),
});

export const blurEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('blur'),
  parameters: z.object({
    radius: z.number().min(0),
  }),
});

export const sharpenEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('sharpen'),
  parameters: z.object({
    strength: z.number().min(0).max(2),
  }),
});

export const maskEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('mask'),
  parameters: z.object({
    sourceId: idSchema,
    mode: z.enum(['alpha', 'luminance']),
    inverted: z.boolean(),
  }),
});

export const shadowEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('shadow'),
  parameters: z.object({
    color: z.string().min(1),
    offsetX: z.number(),
    offsetY: z.number(),
    blur: z.number().min(0),
    opacity: z.number().min(0).max(1),
  }),
});

export const outlineEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('outline'),
  parameters: z.object({
    color: z.string().min(1),
    width: z.number().min(0),
    opacity: z.number().min(0).max(1),
  }),
});

export const lumaKeyEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('luma-key'),
  parameters: z.object({
    threshold: z.number().min(0).max(1),
    smoothness: z.number().min(0).max(1),
    inverted: z.boolean(),
  }),
});

export const pixelateEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('pixelate'),
  parameters: z.object({
    size: z.number().min(1).max(256),
  }),
});

export const vignetteEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('vignette'),
  parameters: z.object({
    strength: z.number().min(0).max(1),
    size: z.number().min(0).max(1),
    softness: z.number().min(0).max(1),
  }),
});

export const featherEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('feather'),
  parameters: z.object({
    amount: z.number().min(0).max(500),
  }),
});

export const glowEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('glow'),
  parameters: z.object({
    color: z.string().min(1),
    blur: z.number().min(0).max(200),
    strength: z.number().min(0).max(4),
    opacity: z.number().min(0).max(1),
  }),
});

export const lutEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('lut'),
  parameters: z.object({
    assetId: idSchema,
    intensity: z.number().min(0).max(1),
  }),
});

export const duotoneEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('duotone'),
  parameters: z.object({
    shadowColor: z.string().min(1),
    highlightColor: z.string().min(1),
    amount: z.number().min(0).max(1),
  }),
});

export const backdropBlurEffectSchema = z.object({
  ...elementEffectBaseFields,
  type: z.literal('backdrop-blur'),
  parameters: z.object({
    radius: z.number().min(0).max(200),
  }),
});

export const elementEffectSchema = z.discriminatedUnion('type', [
  lutEffectSchema,
  duotoneEffectSchema,
  backdropBlurEffectSchema,
  chromaKeyEffectSchema,
  colorCorrectionEffectSchema,
  blurEffectSchema,
  sharpenEffectSchema,
  maskEffectSchema,
  shadowEffectSchema,
  outlineEffectSchema,
  lumaKeyEffectSchema,
  pixelateEffectSchema,
  vignetteEffectSchema,
  featherEffectSchema,
  glowEffectSchema,
]);

/** An effect of a preset: no id, and neither mask nor LUT. */
export const elementEffectTemplateSchema = z.discriminatedUnion('type', [
  backdropBlurEffectSchema.omit({ id: true }),
  chromaKeyEffectSchema.omit({ id: true }),
  lumaKeyEffectSchema.omit({ id: true }),
  colorCorrectionEffectSchema.omit({ id: true }),
  duotoneEffectSchema.omit({ id: true }),
  sharpenEffectSchema.omit({ id: true }),
  pixelateEffectSchema.omit({ id: true }),
  blurEffectSchema.omit({ id: true }),
  vignetteEffectSchema.omit({ id: true }),
  featherEffectSchema.omit({ id: true }),
  shadowEffectSchema.omit({ id: true }),
  glowEffectSchema.omit({ id: true }),
  outlineEffectSchema.omit({ id: true }),
]);

export const elementEffectPresetSchema = z.object({
  id: idSchema,
  formatVersion: z.literal(ELEMENT_EFFECT_PRESET_FORMAT_VERSION),
  name: z.string().trim().min(1).max(128),
  effects: z.array(elementEffectTemplateSchema),
});
