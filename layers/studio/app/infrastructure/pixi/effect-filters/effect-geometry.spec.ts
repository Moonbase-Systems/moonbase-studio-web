import { describe, expect, it } from 'vitest';

import { type Affine, compose, IDENTITY, intersect, invert, screenPadding, textureOrigin } from './effect-geometry';

const apply = (m: Affine, x: number, y: number) => [m.a * x + m.c * y + m.tx, m.b * x + m.d * y + m.ty];

/** A quarter turn, then a move. */
const turned: Affine = { a: 0, b: 1, c: -1, d: 0, tx: 200, ty: 40 };

describe('compose and invert', () => {
  it('applies the inner transform first', () => {
    const scaled: Affine = { ...IDENTITY, a: 2, d: 3 };

    expect(apply(compose(turned, scaled), 1, 1)).toEqual([197, 42]);
  });

  it('maps an output pixel back into the element box', () => {
    const [x, y] = apply(invert(turned)!, ...(apply(turned, 30, 70) as [number, number]));

    expect(x).toBeCloseTo(30);
    expect(y).toBeCloseTo(70);
  });

  it('has no inverse for a box squeezed to nothing', () => {
    expect(invert({ ...IDENTITY, a: 0 })).toBeNull();
  });
});

describe('the layer', () => {
  it('keeps the part of the content inside the box', () => {
    const box = { x: 0, y: 0, width: 100, height: 50 };

    expect(intersect({ x: -20, y: 10, width: 140, height: 20 }, box)).toEqual({ x: 0, y: 10, width: 100, height: 20 });
    expect(intersect({ x: 200, y: 0, width: 10, height: 10 }, box)).toBeNull();
  });

  it('turns screen pixels into output pixels', () => {
    // The frame starts at 10 on screen and is shown at half size.
    expect(textureOrigin(60, 10, 0.5)).toBe(100);
  });

  it('pads by whole screen pixels, never fewer', () => {
    expect(screenPadding(8, 0.45)).toBe(4);
    expect(screenPadding(8, 1)).toBe(8);
    expect(screenPadding(0, 0.5)).toBe(0);
  });
});
