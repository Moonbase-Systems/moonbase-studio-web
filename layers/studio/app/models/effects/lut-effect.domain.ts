import type { AssetId } from '../ids.domain';
import type { ElementEffectBase } from './effect-base.domain';

export type LutEffectParameters = {
  /** An asset of type `other` whose file is a `.cube` 3D LUT. */
  assetId: AssetId;
  intensity: number;
};

export type LutEffect = ElementEffectBase & {
  type: 'lut';
  parameters: LutEffectParameters;
};

export const createDefaultLutEffect = (id: string, assetId: AssetId): LutEffect => ({
  id,
  name: 'LUT',
  enabled: true,
  type: 'lut',
  parameters: { assetId, intensity: 1 },
});
