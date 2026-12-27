import type { ElementEffectBase } from './effect-base.domain';

export type DuotoneEffectParameters = {
  shadowColor: string;
  highlightColor: string;
  amount: number;
};

export type DuotoneEffect = ElementEffectBase & {
  type: 'duotone';
  parameters: DuotoneEffectParameters;
};

export const createDefaultDuotoneEffect = (id: string): DuotoneEffect => ({
  id,
  name: 'Duotone',
  enabled: true,
  type: 'duotone',
  parameters: { shadowColor: '#1b1464', highlightColor: '#ffd166', amount: 1 },
});
