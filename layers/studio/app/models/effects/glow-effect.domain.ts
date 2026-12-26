import type { ElementEffectBase } from './effect-base.domain';

export type GlowEffectParameters = {
  color: string;
  blur: number;
  strength: number;
  opacity: number;
};

export type GlowEffect = ElementEffectBase & {
  type: 'glow';
  parameters: GlowEffectParameters;
};

export const createDefaultGlowEffect = (id: string): GlowEffect => ({
  id,
  name: 'Glow',
  enabled: true,
  type: 'glow',
  parameters: {
    color: '#ffffff',
    blur: 12,
    strength: 1.5,
    opacity: 1,
  },
});
