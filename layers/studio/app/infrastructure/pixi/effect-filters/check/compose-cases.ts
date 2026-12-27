/** Mask, opacity, blend mode and blur, with what the spec says the pixel must be. */
import { BlurFilter, type Container, Graphics } from 'pixi.js';

import { maskCoverage } from '../../../../models/effects/effect-math';
import { type CaseResult, difference, draw, effect, worst } from './check-kit';
import { textureOf } from './per-pixel-cases';

export const rectangle =
  (color: number, x: number, y: number, width: number, height: number) =>
  (content: Container): void =>
    void content.addChild(new Graphics().rect(x, y, width, height).fill(color));

export const composeCases = async (): Promise<CaseResult[]> => {
  const results: CaseResult[] = [];
  const add = (group: string, name: string, result: { error: number; detail: string }, tolerance = 2) =>
    results.push({ group, name, tolerance, ...result });

  // Red 200 of 255 and alpha 255: coverage 200 / 255 everywhere in the mask.
  const mask = textureOf(4, 4, () => [200, 0, 0, 255]);
  const covered = maskCoverage(200 / 255, 1, true, false);
  const white = [255, 255, 255, 255];
  const scaled = (k: number) => white.map((v) => v * k);
  for (const inverted of [false, true]) {
    const inside = scaled(maskCoverage(200 / 255, 1, true, inverted));
    const outside = scaled(maskCoverage(0, 0, false, inverted));
    // The box is 32x32 at (16,16); the content reaches 8 px beyond it on every side.
    const pixels = await draw({
      width: 64,
      height: 64,
      content: rectangle(0xffffff, -8, -8, 48, 48),
      transform: { x: 16, y: 16, width: 32, height: 32 },
      effects: [effect('mask', { sourceId: 'm', mode: 'alpha', inverted })],
      mask,
    });
    add(
      'mask',
      inverted ? 'inverted' : 'plain',
      worst(pixels.at, [
        [32, 32, inside],
        [16, 16, inside],
        [47, 47, inside],
        [15, 32, outside],
        [48, 32, outside],
        [32, 9, outside],
      ]),
    );
  }

  const half = await draw({
    width: 16,
    height: 16,
    content: rectangle(0xffffff, 0, 0, 16, 16),
    effects: [effect('mask', { sourceId: 'm', mode: 'alpha', inverted: false })],
    mask,
    opacity: 0.5,
  });
  add('opacity', 'after the chain', worst(half.at, [[8, 8, scaled(covered * 0.5)]]));

  // Over gray 128: multiply gives gray * color, screen 1 - (1 - gray)(1 - color), add the sum.
  const gray = 128 / 255;
  const color = 100 / 255;
  const blended = [
    ['normal', color],
    ['multiply', gray * color],
    ['screen', 1 - (1 - gray) * (1 - color)],
    ['add', Math.min(1, gray + color)],
  ] as const;
  for (const [blendMode, value] of blended) {
    const pixels = await draw({
      width: 16,
      height: 16,
      background: 0x808080,
      content: rectangle(0x646464, 0, 0, 16, 16),
      effects: [
        effect('color-correction', {
          brightness: 0,
          contrast: 0,
          saturation: 0.5,
          hue: 0,
          gamma: 1,
          temperature: 0,
        }),
      ],
      blendMode,
    });
    add('blend', blendMode, worst(pixels.at, [[8, 8, [value * 255, value * 255, value * 255, 255]]]));
  }

  // The chain's blur is Pixi's BlurFilter of the same strength.
  const scene = { width: 64, height: 64, content: rectangle(0xffffff, 16, 16, 32, 32) };
  const chained = await draw({ ...scene, effects: [effect('blur', { radius: 6 })] });
  const plain = await draw({ ...scene, effects: [], filters: [new BlurFilter({ strength: 6 })] });
  let error = 0;
  for (let y = 0; y < 64; y += 1) {
    for (let x = 0; x < 64; x += 1) {
      error = Math.max(error, difference(chained.at(x, y), plain.at(x, y)));
    }
  }
  add('blur', 'equals BlurFilter', { error, detail: `center ${chained.at(32, 32).join()}` }, 3);

  return results;
};
