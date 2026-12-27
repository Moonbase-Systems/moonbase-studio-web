import type { ElementEffectBase } from './effect-base.domain';

export type VignetteEffectParameters = {
  strength: number;
  size: number;
  softness: number;
};

export type VignetteEffect = ElementEffectBase & {
  type: 'vignette';
  parameters: VignetteEffectParameters;
};

export const createDefaultVignetteEffect = (id: string): VignetteEffect => ({
  id,
  name: 'Vignette',
  enabled: true,
  type: 'vignette',
  parameters: {
    strength: 0.5,
    size: 0.5,
    softness: 0.5,
  },
});
