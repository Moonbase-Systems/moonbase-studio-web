/**
 * Shadow, glow and outline of a white square against the spec's formulas written out here. The
 * blur's expected value comes from the passes of `BlurKernel::gaussian`: a square is separable, so
 * the 2D blur is the product of two 1D ones.
 */
import type { Transform2D } from '../../../../models/common.domain';
import { type CaseResult, draw, effect } from './check-kit';
import { rectangle } from './compose-cases';
import { compare } from './neighbor-cases';
import { textureOf } from './per-pixel-cases';

const FRAME = 160;
/** The square covers [50, 98) on both axes. */
const BOX = { x: 50, y: 50, width: 48, height: 48 };
const END = BOX.x + BOX.width;

/** Weights of the 5-tap kernel, from the outer tap to the middle one. */
const WEIGHTS = [0.153388, 0.221461, 0.250301, 0.221461, 0.153388];

/**
 * One axis of the blurred square, at pixel centers. The layer reaches `pad` pixels beyond the box:
 * taps are clamped to it and there is nothing outside.
 */
const blurredProfile = (sigma: number, pad = 200): ((x: number) => number) => {
  const first = BOX.x - pad;
  let line: number[] = Array.from({ length: BOX.width + 2 * pad }, (_, i) => (i >= pad && i < pad + BOX.width ? 1 : 0));
  const clamped = (i: number): number => line[Math.min(line.length - 1, Math.max(0, i))]!;
  let step = sigma / 1.29229 / Math.sqrt(1.328125);
  for (let pass = 0; pass < 4 && sigma > 0; pass += 1) {
    const at = (x: number): number => {
      const low = Math.floor(x);
      const t = x - low;
      return clamped(low) * (1 - t) + clamped(low + 1) * t;
    };
    line = line.map((_, i) => WEIGHTS.reduce((sum, weight, k) => sum + weight * at(i + (k - 2) * step), 0));
    step *= 0.5;
  }
  return (x) => line[x - first] ?? 0;
};

const squareAlpha = (x: number, y: number): number => (x >= BOX.x && x < END && y >= BOX.y && y < END ? 1 : 0);

/** The square's alpha at a point, between pixel centers. */
const bilinear = (x: number, y: number): number => {
  const [u, v] = [x - 0.5, y - 0.5];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [s, t] = [u - i, v - j];
  return (
    squareAlpha(i, j) * (1 - s) * (1 - t) +
    squareAlpha(i + 1, j) * s * (1 - t) +
    squareAlpha(i, j + 1) * (1 - s) * t +
    squareAlpha(i + 1, j + 1) * s * t
  );
};

type Premultiplied = [number, number, number, number];

const painted = (color: readonly number[], alpha: number): Premultiplied => [
  color[0]! * alpha,
  color[1]! * alpha,
  color[2]! * alpha,
  alpha,
];

const over = (top: Premultiplied, under: Premultiplied): Premultiplied =>
  top.map((value, i) => value + under[i]! * (1 - top[3])) as Premultiplied;

const bytes = (color: Premultiplied, opacity = 1): number[] => color.map((value) => value * opacity * 255);

const SHADOW = { color: '#ff0000', offsetX: 20, offsetY: 12, blur: 0, opacity: 0.8 };
const GLOW = { color: '#00ff00', blur: 8, strength: 1.5, opacity: 0.7 };
const OUTLINE = { color: '#0000ff', width: 9, opacity: 0.6 };

/** What the spec draws for the square with these edge effects, at a pixel. */
const edgesAt = (
  effects: { shadow?: typeof SHADOW; glow?: typeof GLOW; outline?: typeof OUTLINE },
  layer: (x: number, y: number) => number = squareAlpha,
) => {
  const shadowProfile = effects.shadow && blurredProfile(effects.shadow.blur);
  const glowProfile = effects.glow && blurredProfile(effects.glow.blur);
  return (x: number, y: number, opacity = 1): number[] => {
    let color: Premultiplied = [0, 0, 0, 0];
    const { shadow, glow, outline } = effects;
    if (shadow) {
      const s = shadowProfile!(x - shadow.offsetX) * shadowProfile!(y - shadow.offsetY);
      color = painted([1, 0, 0], s * shadow.opacity);
    }
    if (glow) {
      const g = Math.min(1, glowProfile!(x) * glowProfile!(y) * glow.strength) * glow.opacity;
      color = over(painted([0, 1, 0], g), color);
    }
    if (outline) {
      let most = 0;
      for (let k = 0; k < 16; k += 1) {
        const angle = (2 * Math.PI * k) / 16;
        for (const r of [outline.width, outline.width / 2]) {
          most = Math.max(most, bilinear(x + 0.5 + r * Math.cos(angle), y + 0.5 + r * Math.sin(angle)));
        }
      }
      color = over(painted([0, 0, 1], most * outline.opacity), color);
    }
    return bytes(over(painted([1, 1, 1], layer(x, y)), color), opacity);
  };
};

const square = (effects: Parameters<typeof draw>[0]['effects'], placed: Partial<Transform2D> = BOX) => ({
  width: FRAME,
  height: FRAME,
  transform: placed,
  content: rectangle(0xffffff, 0, 0, placed.width ?? BOX.width, placed.height ?? BOX.height),
  effects,
});

export const edgeCases = async (): Promise<CaseResult[]> => {
  const results: CaseResult[] = [];
  const add = (group: string, name: string, result: { error: number; detail: string }, tolerance = 2) =>
    results.push({ group, name, tolerance, ...result });

  for (const blur of [0, 8, 20]) {
    const shadow = { ...SHADOW, blur };
    const expected = edgesAt({ shadow });
    const pixels = await draw(square([effect('shadow', shadow)]));
    add(
      'shadow',
      `blur ${blur}`,
      compare(pixels, (x, y) => expected(x, y)),
      blur ? 3 : 2,
    );
  }

  // The spec multiplies the 8-bit blur by the strength, so its rounding (the faint tail goes to 0)
  // is multiplied too: the limit is 4, not the 3 of a plain blur. Measured 3.4 at strength 1.5.
  const glow = edgesAt({ glow: GLOW });
  const glowPixels = await draw(square([effect('glow', GLOW)]));
  add(
    'glow',
    'blur 8, strength 1.5',
    compare(glowPixels, (x, y) => glow(x, y)),
    4,
  );

  for (const width of [2, 9, 32]) {
    const outline = { ...OUTLINE, width };
    const expected = edgesAt({ outline });
    add(
      'outline',
      `width ${width}`,
      compare(await draw(square([effect('outline', outline)])), (x, y) => expected(x, y)),
    );
  }

  // All three in their order, the element's opacity over the whole.
  const all = edgesAt({ shadow: SHADOW, glow: GLOW, outline: OUTLINE });
  add(
    'edges together',
    'order and opacity',
    compare(
      await draw({
        ...square([effect('outline', OUTLINE), effect('glow', GLOW), effect('shadow', SHADOW)]),
        opacity: 0.5,
      }),
      (x, y) => all(x, y, 0.5),
    ),
    3,
  );

  // The shadow comes from the alpha the mask leaves.
  const covered = 200 / 255;
  const masked = await draw({
    ...square([effect('shadow', SHADOW), effect('mask', { sourceId: 'm', mode: 'alpha', inverted: false })]),
    mask: textureOf(4, 4, () => [200, 0, 0, 255]),
  });
  add(
    'edges together',
    'after the mask',
    compare(masked, (x, y) => {
      const s = squareAlpha(x - SHADOW.offsetX, y - SHADOW.offsetY) * covered * SHADOW.opacity;
      return bytes(over(painted([1, 1, 1], squareAlpha(x, y) * covered), painted([1, 0, 0], s)));
    }),
  );

  // The blur feeds the edge effects: the shadow is of the blurred square. Blur strength 6 is a
  // Gaussian of sigma 6 * 1.29229. The layer grows by both paddings: 12 and the shadow's 20.
  const soft = blurredProfile(6 * 1.29229, 32);
  const blurred = await draw(square([effect('shadow', SHADOW), effect('blur', { radius: 6 })]));
  add(
    'edges together',
    'after the blur',
    compare(blurred, (x, y) => {
      if (Math.min(x, y) < BOX.x - 32 || Math.max(x, y) >= END + 32) {
        return [0, 0, 0, 0];
      }
      const s = soft(x - SHADOW.offsetX) * soft(y - SHADOW.offsetY) * SHADOW.opacity;
      return bytes(over(painted([1, 1, 1], soft(x) * soft(y)), painted([1, 0, 0], s)));
    }),
    3,
  );

  // The body is outside the frame, its edge effects reach into it.
  const offFrame = [
    ['shadow, body wholly outside', { x: -60, y: 50, width: 48, height: 48 }],
    ['shadow, body partly outside', { x: -30, y: -20, width: 48, height: 48 }],
  ] as const;
  for (const [name, placed] of offFrame) {
    const shadow = { ...SHADOW, offsetX: 80, offsetY: 30 };
    const inSquare = (x: number, y: number) =>
      x >= placed.x && x < placed.x + 48 && y >= placed.y && y < placed.y + 48 ? 1 : 0;
    const pixels = await draw(square([effect('shadow', shadow)], placed));
    add(
      'off frame',
      name,
      compare(pixels, (x, y) => {
        const s = inSquare(x - shadow.offsetX, y - shadow.offsetY) * shadow.opacity;
        return bytes(over(painted([1, 1, 1], inSquare(x, y)), painted([1, 0, 0], s)));
      }),
    );
  }
  const beside = { x: -52, y: 50, width: 48, height: 48 };
  const outlined = await draw(square([effect('outline', { ...OUTLINE, width: 12 })], beside));
  add(
    'off frame',
    'outline, body wholly outside',
    compare(outlined, (x, y) => {
      // The body ends 4 pixels left of the frame: the 12 pixel outline shows up to x = 7.
      if (y < 60 || y > 88) {
        return null;
      }
      return x < 7 ? bytes(painted([0, 0, 1], OUTLINE.opacity)) : x > 9 ? [0, 0, 0, 0] : null;
    }),
  );
  const glowing = await draw(square([effect('glow', { ...GLOW, blur: 12, strength: 4 })], beside));
  // Only that something arrives: the value at one point outside the body is checked above.
  const arrived = glowing.at(0, 74)[3];
  add('off frame', 'glow, body wholly outside', { error: arrived > 20 ? 0 : 255, detail: `alpha at edge ${arrived}` });

  return results;
};
