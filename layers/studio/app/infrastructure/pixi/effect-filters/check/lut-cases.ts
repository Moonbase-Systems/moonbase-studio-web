/**
 * Larger tables than the golden ones, every pixel of a picture against `lutPixel`, and the LUT
 * through the real engine, which reads the file of an asset.
 */
import { Sprite } from 'pixi.js';

import { parseCubeLut } from '../../../../models/effects/cube-lut';
import { colorCorrectionPixel, duotonePixel, lutPixel, type Rgba } from '../../../../models/effects/effect-math';
import type { AssetId } from '../../../../models/ids.domain';
import { holdAssetBlob } from '../../../assets/asset-session';
import { createLutTexture } from '../lut-texture';
import { type CaseResult, draw, effect, premultiplied } from './check-kit';
import { engineCase, gray, scene, shape } from './engine-cases';
import { compare } from './neighbor-cases';
import { textureOf } from './per-pixel-cases';

/** A `.cube` file; `value` takes a lattice point as 0..1 per axis. */
const cubeFile = (size: number, value: (r: number, g: number, b: number) => readonly number[]): string => {
  const rows = [`LUT_3D_SIZE ${size}`];
  for (let k = 0; k < size; k += 1) {
    for (let j = 0; j < size; j += 1) {
      for (let i = 0; i < size; i += 1) {
        rows.push(
          value(i / (size - 1), j / (size - 1), k / (size - 1))
            .map((v) => v.toFixed(6))
            .join(' '),
        );
      }
    }
  }
  return rows.join('\n');
};

/** A contrast curve with a little crosstalk, so a mixed up axis shows. */
const curve = (r: number, g: number, b: number): number[] => {
  const s = (x: number) => x * x * (3 - 2 * x);
  return [s(r) * 0.9 + g * 0.1, s(g) * 0.9 + b * 0.1, s(b) * 0.9 + r * 0.1];
};

/** Values far outside 0..1: clamped only after the interpolation. */
const beyond = (r: number, g: number, b: number): number[] => [r * 3 - 1, g * -2 + 1.5, (b - 0.5) * 4 + 0.5];

/** 64 x 64 opaque colors spread over the cube. */
const colors = (x: number, y: number): [number, number, number, number] => [
  (x * 4 + (y % 4)) % 256,
  (y * 4 + (x % 4)) % 256,
  ((x + y * 7) * 9) % 256,
  255,
];

const straight = (x: number, y: number): Rgba => colors(x, y).map((v) => v / 255) as unknown as Rgba;

const correction = { brightness: 0.1, contrast: 0.3, saturation: -0.4, hue: 40, gamma: 1.3, temperature: 0.2 };
const duotone = { shadowColor: '#1b1464', highlightColor: '#ffd166', amount: 0.6 };

export const lutCases = async (): Promise<CaseResult[]> => {
  const results: CaseResult[] = [];
  const picture = textureOf(64, 64, colors);
  const content = (parent: { addChild: (child: Sprite) => unknown }) => void parent.addChild(new Sprite(picture));

  const tables = [
    ['lut', 'contrast curve, 17 points', cubeFile(17, curve), 1],
    ['lut', 'contrast curve, 33 points', cubeFile(33, curve), 1],
    ['lut', 'contrast curve, 65 points', cubeFile(65, curve), 1],
    ['lut', 'intensity 0.5', cubeFile(33, curve), 0.5],
    ['lut', 'values outside 0..1', cubeFile(4, beyond), 1],
  ] as const;
  for (const [group, name, file, intensity] of tables) {
    const table = parseCubeLut(file)!;
    const lut = createLutTexture(table);
    const pixels = await draw({
      width: 64,
      height: 64,
      content,
      effects: [effect('lut', { assetId: 'curve', intensity })],
      lut,
    });
    results.push({
      group,
      name,
      tolerance: 2,
      ...compare(pixels, (x, y) =>
        premultiplied(lutPixel(straight(x, y), table, { assetId: 'curve' as AssetId, intensity })),
      ),
    });
    lut.source.destroy();
  }

  const table = parseCubeLut(cubeFile(17, curve))!;
  const lut = createLutTexture(table);
  const chained = await draw({
    width: 64,
    height: 64,
    content,
    // The order of the array is not the order of the steps.
    effects: [
      effect('duotone', duotone),
      effect('lut', { assetId: 'curve', intensity: 0.8 }),
      effect('color-correction', correction),
    ],
    lut,
  });
  results.push({
    group: 'chain order',
    name: 'color-correction, lut, duotone',
    tolerance: 2,
    ...compare(chained, (x, y) => {
      const corrected = colorCorrectionPixel(straight(x, y), correction);
      const graded = lutPixel(corrected, table, { assetId: 'curve' as AssetId, intensity: 0.8 });
      return premultiplied(duotonePixel(graded, duotone));
    }),
  });
  lut.source.destroy();
  picture.destroy(true);

  // Through the engine: the file is the asset's bytes. New bytes under it are another table, and a
  // file that is no LUT, or none at all, leaves the element as it is.
  const inverting = cubeFile(2, (r, g, b) => [1 - r, 1 - g, 1 - b]);
  const box = { x: 80, y: 40, width: 160, height: 100 };
  const graded = (assetId: string) => scene([shape('a', '#ffffff', box, [effect('lut', { assetId, intensity: 1 })])]);
  holdAssetBlob('invert', new Blob([inverting]));
  holdAssetBlob('broken', new Blob(['LUT_1D_SIZE 2\n0 0 0\n1 1 1\n']));
  results.push(
    ...(await engineCase('engine', 'lut of an asset', graded('invert'), [[160, 90, gray(0)]])),
    ...(await engineCase('engine', 'file that is no lut', graded('broken'), [[160, 90, gray(255)]])),
    ...(await engineCase('engine', 'missing lut file', graded('nowhere'), [[160, 90, gray(255)]])),
    ...(await engineCase(
      'engine',
      'another lut',
      [graded('invert'), graded('broken'), graded('invert')],
      [[160, 90, gray(0)]],
    )),
  );
  return results;
};
