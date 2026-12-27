import type { ElementEffectBase } from './effect-base.domain';

export type LumaKeyEffectParameters = {
  threshold: number;
  smoothness: number;
  inverted: boolean;
};

export type LumaKeyEffect = ElementEffectBase & {
  type: 'luma-key';
  parameters: LumaKeyEffectParameters;
};

export const createDefaultLumaKeyEffect = (id: string): LumaKeyEffect => ({
  id,
  name: 'Luma key',
  enabled: true,
  type: 'luma-key',
  parameters: {
    threshold: 0.1,
    smoothness: 0.1,
    inverted: false,
  },
});
