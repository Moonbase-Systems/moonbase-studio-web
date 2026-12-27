import type { ElementEffectBase } from './effect-base.domain';

/** `chroma` compares the color without its brightness, `color` compares the whole color. */
export type ChromaKeyMode = 'chroma' | 'color';

export type ChromaKeyEffectParameters = {
  keyColor: string;
  similarity: number;
  smoothness: number;
  spill: number;
  /** Absent means `chroma`. */
  mode?: ChromaKeyMode;
};

export type ChromaKeyEffect = ElementEffectBase & {
  type: 'chroma-key';
  parameters: ChromaKeyEffectParameters;
};

export const createDefaultChromaKeyEffect = (id: string): ChromaKeyEffect => ({
  id,
  name: 'Chroma key',
  enabled: true,
  type: 'chroma-key',
  parameters: {
    keyColor: '#00ff00',
    similarity: 0.4,
    smoothness: 0.1,
    spill: 0.1,
  },
});
