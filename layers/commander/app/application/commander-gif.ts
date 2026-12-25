import type { GifColor } from 'gifenc';

import { KEY_SIDE } from '../models/commander-picture.domain';

/** One frame of a key, 128 × 128 pixels in RGBA. */
export type KeyFrame = { rgba: Uint8ClampedArray; delayMs: number };

/** Comes with the first picture. Its package has no named exports for the server, which never needs it. */
const encoder = () => import('gifenc');

const PIXELS = KEY_SIDE * KEY_SIDE;
/** Browsers and the deck both treat a shorter time as a slow frame. */
const SHORTEST_MS = 20;
/** Shades of an icon. The deck draws them between the two colours of the key. */
const SHADES = 32;
const SHADE_PALETTE: GifColor[] = Array.from({ length: SHADES }, (_, step) => {
  const light = Math.round((step * 255) / (SHADES - 1));
  return [light, light, light];
});
/** Sum of the differences of red, green and blue under which a pixel counts as the same. */
const SAME = 18;

/** A GIF in shades of grey, played once. `frames` hold the light of each pixel, 0 to 255. */
export const encodeIconGif = async (
  frames: readonly Uint8ClampedArray[],
  delayMs: number,
): Promise<Uint8Array<ArrayBuffer>> => {
  const { GIFEncoder } = await encoder();
  const gif = GIFEncoder();
  for (const light of frames) {
    const index = Uint8Array.from(light, (value) => Math.round((value * (SHADES - 1)) / 255));
    gif.writeFrame(index, KEY_SIDE, KEY_SIDE, { palette: SHADE_PALETTE, delay: delayMs, repeat: -1 });
  }
  gif.finish();
  return gif.bytes();
};

/** Lets the page draw between two frames. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve));

/** A GIF in colours. A pixel that stays as it was is left out, which makes a still background cheap. */
export const encodeGif = async (frames: readonly KeyFrame[], colors: number): Promise<Uint8Array<ArrayBuffer>> => {
  const { applyPalette, GIFEncoder, quantize } = await encoder();
  const gif = GIFEncoder();
  /** The colour each pixel had when it was last written, before the palette changed it. */
  const written = new Uint8Array(PIXELS * 3);
  /** A GIF counts in hundredths of a second. What one frame loses, the next one gives back. */
  let owedMs = 0;
  for (const [number, { rgba, delayMs }] of frames.entries()) {
    owedMs += Math.max(SHORTEST_MS, delayMs);
    const delay = Math.round(owedMs / 10) * 10;
    owedMs -= delay;
    await breathe();
    // One place in the palette is for the pixels that stay.
    const palette = quantize(rgba, colors - 1, { format: 'rgb565' });
    const index = applyPalette(rgba, palette);
    const nothing = palette.length;
    for (let pixel = 0; pixel < PIXELS; pixel += 1) {
      const from = pixel * 4;
      const to = pixel * 3;
      const change =
        Math.abs(rgba[from]! - written[to]!) +
        Math.abs(rgba[from + 1]! - written[to + 1]!) +
        Math.abs(rgba[from + 2]! - written[to + 2]!);
      if (number > 0 && change <= SAME) {
        index[pixel] = nothing;
      } else {
        written.set(rgba.subarray(from, from + 3), to);
      }
    }
    gif.writeFrame(index, KEY_SIDE, KEY_SIDE, {
      palette: [...palette, [0, 0, 0]],
      delay,
      repeat: 0,
      transparent: number > 0,
      transparentIndex: nothing,
      dispose: 1,
    });
  }
  gif.finish();
  return gif.bytes();
};

/** Every second frame, with the time of the ones left out. */
const thinned = (frames: readonly KeyFrame[]): KeyFrame[] =>
  frames
    .filter((_, number) => number % 2 === 0)
    .map(({ rgba, delayMs }, number) => ({ rgba, delayMs: delayMs + (frames[number * 2 + 1]?.delayMs ?? 0) }));

/** The best GIF that fits in `most` bytes: first fewer colours, then fewer frames. `null`: none does. */
export const fitGif = async (frames: readonly KeyFrame[], most: number): Promise<Uint8Array<ArrayBuffer> | null> => {
  for (let kept: readonly KeyFrame[] = frames; ; kept = thinned(kept)) {
    for (const colors of [256, 128, 64, 32]) {
      const gif = await encodeGif(kept, colors);
      if (gif.length <= most) {
        return gif;
      }
      // Fewer colours save a half at most.
      if (gif.length > most * 3 && kept.length > 1) {
        break;
      }
    }
    if (kept.length <= 1) {
      return null;
    }
  }
};
