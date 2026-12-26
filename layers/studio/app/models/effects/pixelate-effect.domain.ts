import type { ElementEffectBase } from './effect-base.domain';

export type PixelateEffectParameters = {
  size: number;
};

export type PixelateEffect = ElementEffectBase & {
  type: 'pixelate';
  parameters: PixelateEffectParameters;
};

export const createDefaultPixelateEffect = (id: string): PixelateEffect => ({
  id,
  name: 'Pixelate',
  enabled: true,
  type: 'pixelate',
  parameters: {
    size: 12,
  },
});
