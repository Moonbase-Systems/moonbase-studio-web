/** Every golden case through the real filters, as a solid layer. */
import { BufferImageSource, Sprite, Texture } from 'pixi.js';

import { parseCubeLut } from '../../../../models/effects/cube-lut';
import { effectGoldens } from '../../../../serialization/effect-goldens';
import { createLutTexture } from '../lut-texture';
import { type CaseResult, difference, draw, effect, premultiplied } from './check-kit';

/** A texture from straight RGBA bytes, `pixel(x, y)` for each texel. */
export const textureOf = (
  width: number,
  height: number,
  pixel: (x: number, y: number) => readonly number[],
): Texture => {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      data.set(pixel(x, y), (y * width + x) * 4);
    }
  }
  const source = new BufferImageSource({ resource: data, width, height, format: 'rgba8unorm', scaleMode: 'nearest' });
  return new Texture({ source });
};

export const goldenCases = async (): Promise<CaseResult[]> => {
  const results: CaseResult[] = [];
  for (const [index, golden] of effectGoldens().entries()) {
    // A LUT golden carries the text of its file; the effect only names it.
    const lut = golden.type === 'lut' ? createLutTexture(parseCubeLut(golden.cube)!) : undefined;
    const parameters = golden.type === 'lut' ? { assetId: 'golden', ...golden.parameters } : golden.parameters;
    const bytes = golden.input.map((value) => Math.round(value * 255));
    const texture = textureOf(8, 8, () => bytes);
    const pixels = await draw({
      width: 8,
      height: 8,
      content: (content) => void content.addChild(new Sprite(texture)),
      effects: [effect(golden.type, parameters)],
      lut,
    });
    const actual = pixels.at(4, 4);
    const expected = premultiplied(golden.output);
    results.push({
      group: golden.type,
      name: `golden ${index} ${JSON.stringify(golden.input)}`,
      error: difference(actual, expected),
      tolerance: 2,
      detail: `got ${actual.join()} want ${expected.map((v) => v.toFixed(1)).join()}`,
    });
    texture.destroy(true);
    lut?.source.destroy();
  }
  return results;
};
