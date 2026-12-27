/**
 * Where the pixels of an element's layer are: in the output frame and in the element box. Pure, so
 * the mapping is testable without a GPU.
 */

/** Maps `(x, y)` to `(a x + c y + tx, b x + d y + ty)`, as Pixi's `Matrix`. */
export type Affine = { a: number; b: number; c: number; d: number; tx: number; ty: number };

export const IDENTITY: Affine = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };

/** First `inner`, then `outer`. */
export const compose = (outer: Affine, inner: Affine): Affine => ({
  a: outer.a * inner.a + outer.c * inner.b,
  b: outer.b * inner.a + outer.d * inner.b,
  c: outer.a * inner.c + outer.c * inner.d,
  d: outer.b * inner.c + outer.d * inner.d,
  tx: outer.a * inner.tx + outer.c * inner.ty + outer.tx,
  ty: outer.b * inner.tx + outer.d * inner.ty + outer.ty,
});

/** `null` for a transform that squeezes the plane to a line or a point. */
export const invert = ({ a, b, c, d, tx, ty }: Affine): Affine | null => {
  const determinant = a * d - b * c;
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) {
    return null;
  }
  return {
    a: d / determinant,
    b: -b / determinant,
    c: -c / determinant,
    d: a / determinant,
    tx: (c * ty - d * tx) / determinant,
    ty: (b * tx - a * ty) / determinant,
  };
};

export type Box = { x: number; y: number; width: number; height: number };

/** The part of `bounds` inside `box`; `null` when nothing is. */
export const intersect = (bounds: Box, box: Box): Box | null => {
  const x = Math.max(bounds.x, box.x);
  const y = Math.max(bounds.y, box.y);
  const width = Math.min(bounds.x + bounds.width, box.x + box.width) - x;
  const height = Math.min(bounds.y + bounds.height, box.y + box.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
};

/**
 * The output pixel at the top left corner of a filter texture that starts at `boundsMin` in screen
 * pixels, when the output frame starts at `frameOrigin` and is drawn `scale` times its size.
 */
export const textureOrigin = (boundsMin: number, frameOrigin: number, scale: number): number =>
  (boundsMin - frameOrigin) / scale;

/** A length in output pixels as whole screen pixels, never shorter. */
export const screenPadding = (outputPixels: number, scale: number): number =>
  Math.max(0, Math.ceil(outputPixels * scale - 1e-6));
