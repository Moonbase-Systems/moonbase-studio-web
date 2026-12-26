import type { SourceId } from '../ids.domain';
import type { ElementEffectBase } from './effect-base.domain';

export type MaskEffectMode = 'alpha' | 'luminance';

export type MaskEffectParameters = {
  sourceId: SourceId;
  mode: MaskEffectMode;
  inverted: boolean;
};

export type MaskEffect = ElementEffectBase & {
  type: 'mask';
  parameters: MaskEffectParameters;
};

export const createDefaultMaskEffect = (id: string, sourceId: SourceId): MaskEffect => ({
  id,
  name: 'Mask',
  enabled: true,
  type: 'mask',
  parameters: { sourceId, mode: 'alpha', inverted: false },
});
