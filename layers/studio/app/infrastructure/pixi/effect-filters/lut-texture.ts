/** A parsed LUT on the GPU. */
import { BufferImageSource } from 'pixi.js';

import type { CubeLut } from '../../../models/effects/cube-lut';
import type { Rgb } from '../../../models/effects/effect-math';
import { lutAtlas } from './lut-atlas';

export type LutTexture = {
  source: BufferImageSource;
  size: number;
  domainMin: Rgb;
  domainMax: Rgb;
};

/** Float texels: sampling them with `texelFetch` is part of WebGL 2, which the effect shaders need. */
export const createLutTexture = (lut: CubeLut): LutTexture => {
  const { width, height, data } = lutAtlas(lut);
  const source = new BufferImageSource({
    resource: data,
    width,
    height,
    format: 'rgba32float',
    scaleMode: 'nearest',
    alphaMode: 'no-premultiply-alpha',
    autoGenerateMipmaps: false,
  });
  return { source, size: lut.size, domainMin: lut.domainMin, domainMax: lut.domainMax };
};
