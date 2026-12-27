import type { ElementEffectBase } from './effect-base.domain';

export type BackdropBlurEffectParameters = {
  /** Gaussian sigma in output pixels. */
  radius: number;
};

export type BackdropBlurEffect = ElementEffectBase & {
  type: 'backdrop-blur';
  parameters: BackdropBlurEffectParameters;
};

export const createDefaultBackdropBlurEffect = (id: string): BackdropBlurEffect => ({
  id,
  name: 'Backdrop blur',
  enabled: true,
  type: 'backdrop-blur',
  parameters: { radius: 24 },
});
