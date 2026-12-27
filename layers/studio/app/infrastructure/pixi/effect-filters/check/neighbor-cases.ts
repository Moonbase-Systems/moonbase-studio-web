/**
 * Sharpen, pixelate, vignette and feather, every pixel against the formula of the spec written out
 * here (vignette and feather through `effect-math.ts`).
 */
import { Sprite } from 'pixi.js';

import type { Transform2D } from '../../../../models/common.domain';
import { featherPixel, vignettePixel } from '../../../../models/effects/effect-math';
import { type CaseResult, difference, draw, effect, type Pixels, transform } from './check-kit';
import { rectangle } from './compose-cases';
import { textureOf } from './per-pixel-cases';

/** The largest difference over the pixels `expected` has an answer for. */
export const compare = (
  pixels: Pixels,
  expected: (x: number, y: number) => readonly number[] | null,
): { error: number; detail: string } => {
  let error = 0;
  let detail = '';
  for (let y = 0; y < pixels.height; y += 1) {
    for (let x = 0; x < pixels.width; x += 1) {
      const want = expected(x, y);
      if (!want) {
        continue;
      }
      const got = pixels.at(x, y);
      const off = difference(got, want);
      if (off >= error) {
        error = off;
        detail = `worst (${x},${y}) got ${got.join()} want ${want.map((v) => v.toFixed(1)).join()}`;
      }
    }
  }
  return { error, detail };
};

/** An opaque picture whose neighbors differ. */
const pattern = (x: number, y: number): [number, number, number, number] => [
  (x * 37 + y * 11) % 256,
  (x * 5 + y * 53) % 256,
  ((x + y) % 2) * 200 + 20,
  255,
];

const picture = (width: number, height: number, x: number, y: number) => {
  const texture = textureOf(width, height, pattern);
  return (content: { addChild: (child: Sprite) => unknown }) => {
    const sprite = new Sprite(texture);
    sprite.position.set(x, y);
    content.addChild(sprite);
  };
};

/**
 * Where an output pixel center lies in the element box: back through the move, the turn around the
 * anchor, the scale and the flip.
 */
const boxPoint = (placed: Transform2D, x: number, y: number): { x: number; y: number } => {
  const { width, height, anchorX, anchorY } = placed;
  const angle = (-placed.rotation * Math.PI) / 180;
  const dx = x - (placed.x + anchorX * width);
  const dy = y - (placed.y + anchorY * height);
  const px = (dx * Math.cos(angle) - dy * Math.sin(angle)) / placed.scaleX + anchorX * width;
  const py = (dx * Math.sin(angle) + dy * Math.cos(angle)) / placed.scaleY + anchorY * height;
  return { x: placed.flipX ? width - px : px, y: placed.flipY ? height - py : py };
};

/** A pixel this far inside the box is not on the antialiased edge. */
const inside = (at: { x: number; y: number }, placed: Transform2D): boolean =>
  at.x > 1.5 && at.y > 1.5 && at.x < placed.width - 1.5 && at.y < placed.height - 1.5;

export const neighborCases = async (): Promise<CaseResult[]> => {
  const results: CaseResult[] = [];
  const add = (group: string, name: string, result: { error: number; detail: string }) =>
    results.push({ group, name, tolerance: 2, ...result });

  const boxes: [string, Transform2D][] = [
    ['plain', transform({ x: 20, y: 24, width: 80, height: 60 })],
    [
      'rotated, scaled and flipped',
      transform({ x: 24, y: 30, width: 60, height: 40, rotation: 30, scaleX: 1.4, scaleY: 1.2, flipX: true }),
    ],
  ];
  const parameters = {
    vignette: { strength: 0.8, size: 0.6, softness: 0.4 },
    feather: { amount: 12 },
  };
  for (const [name, placed] of boxes) {
    for (const type of ['vignette', 'feather'] as const) {
      const pixels = await draw({
        width: 128,
        height: 128,
        transform: placed,
        content: rectangle(0xc8a050, 0, 0, placed.width, placed.height),
        effects: [effect(type, parameters[type])],
      });
      add(
        type,
        name,
        compare(pixels, (x, y) => {
          const at = boxPoint(placed, x + 0.5, y + 0.5);
          if (!inside(at, placed)) {
            return null;
          }
          const input = [200 / 255, 160 / 255, 80 / 255, 1] as const;
          const [r, g, b, a] =
            type === 'vignette'
              ? vignettePixel(input, at.x / placed.width, at.y / placed.height, parameters.vignette)
              : featherPixel(input, at.x, at.y, placed.width, placed.height, parameters.feather);
          return [r * a * 255, g * a * 255, b * a * 255, a * 255];
        }),
      );
    }
  }

  // The layer is the picture itself, so its edge pixels take themselves for the missing neighbor.
  for (const strength of [0.5, 2]) {
    const pixels = await draw({
      width: 64,
      height: 64,
      content: picture(40, 30, 7, 9),
      effects: [effect('sharpen', { strength })],
    });
    const at = (x: number, y: number) => pattern(Math.min(39, Math.max(0, x)), Math.min(29, Math.max(0, y)));
    add(
      'sharpen',
      `strength ${strength}`,
      compare(pixels, (x, y) => {
        const [u, v] = [x - 7, y - 9];
        if (u < 0 || v < 0 || u >= 40 || v >= 30) {
          return [0, 0, 0, 0];
        }
        const around = [at(u, v - 1), at(u, v + 1), at(u + 1, v), at(u - 1, v)];
        const rgb = at(u, v)
          .slice(0, 3)
          .map((p, i) =>
            Math.min(255, Math.max(0, p + strength * (4 * p - around.reduce((sum, n) => sum + n[i]!, 0)))),
          );
        return [...rgb, 255];
      }),
    );
  }

  // Blocks start at the frame's corner, so a picture placed off them is cut by them.
  for (const size of [8, 7]) {
    const pixels = await draw({
      width: 64,
      height: 64,
      content: picture(40, 30, 5, 3),
      effects: [effect('pixelate', { size })],
    });
    const taken = (value: number, start: number, length: number) =>
      Math.min(length - 1, Math.max(0, Math.floor((Math.floor(value / size) + 0.5) * size) - start));
    add(
      'pixelate',
      `size ${size}`,
      compare(pixels, (x, y) => {
        if (x < 5 || y < 3 || x >= 45 || y >= 33) {
          return [0, 0, 0, 0];
        }
        return pattern(taken(x, 5, 40), taken(y, 3, 30));
      }),
    );
  }

  return results;
};
