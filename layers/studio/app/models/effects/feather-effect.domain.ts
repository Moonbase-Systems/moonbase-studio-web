import type { ElementEffectBase } from './effect-base.domain';

export type FeatherEffectParameters = {
  amount: number;
};

export type FeatherEffect = ElementEffectBase & {
  type: 'feather';
  parameters: FeatherEffectParameters;
};

export const createDefaultFeatherEffect = (id: string): FeatherEffect => ({
  id,
  name: 'Feather',
  enabled: true,
  type: 'feather',
  parameters: {
    amount: 24,
  },
});
