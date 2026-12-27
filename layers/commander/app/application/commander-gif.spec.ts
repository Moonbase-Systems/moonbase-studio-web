import { describe, expect, it } from 'vitest';

import { KEY_SIDE } from '../models/commander-picture.domain';
import { encodeGif, encodeIconGif, fitGif, type KeyFrame } from './commander-gif';

const PIXELS = KEY_SIDE * KEY_SIDE;

const frame = (paint: (x: number, y: number) => [number, number, number], delayMs = 66): KeyFrame => {
  const rgba = new Uint8ClampedArray(PIXELS * 4);
  for (let pixel = 0; pixel < PIXELS; pixel += 1) {
    rgba.set([...paint(pixel % KEY_SIDE, Math.floor(pixel / KEY_SIDE)), 255], pixel * 4);
  }
  return { rgba, delayMs };
};
/** The same noise in every run. */
const noise = (seed: number) => {
  let state = seed;
  return frame(() => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return [state % 256, (state >> 8) % 256, (state >> 16) % 256];
  });
};
const text = (gif: Uint8Array) => new TextDecoder('latin1').decode(gif);
/** The control block of each frame: 21 F9 04, flags, time in hundredths, transparent place, 00. */
const controls = (gif: Uint8Array) =>
  [...gif.keys()]
    .filter((at) => gif[at] === 0x21 && gif[at + 1] === 0xf9 && gif[at + 2] === 4 && gif[at + 7] === 0)
    .map((at) => ({ transparent: (gif[at + 3]! & 1) === 1, hundredths: gif[at + 4]! + gif[at + 5]! * 256 }));

describe('GIFs for the deck', () => {
  it('writes an icon that plays once', async () => {
    const gif = await encodeIconGif([new Uint8ClampedArray(PIXELS), new Uint8ClampedArray(PIXELS).fill(255)], 30);
    expect(text(gif).startsWith('GIF89a')).toBe(true);
    expect([gif[6], gif[8]]).toEqual([KEY_SIDE, KEY_SIDE]);
    expect(controls(gif).map(({ hundredths }) => hundredths)).toEqual([3, 3]);
    expect(text(gif)).not.toContain('NETSCAPE');
  });

  it('writes only what changes in a film, and repeats it', async () => {
    const still = (x: number, y: number): [number, number, number] => [x * 2, y * 2, 90];
    const moved = frame((x, y) => (x < 10 && y < 10 ? [255, 255, 255] : still(x, y)));
    const one = await encodeGif([frame(still)], 64);
    const two = await encodeGif([frame(still), moved], 64);
    expect(controls(two).map(({ transparent }) => transparent)).toEqual([false, true]);
    expect(two.length - one.length).toBeLessThan(one.length / 3);
    expect(text(two)).toContain('NETSCAPE');
  });

  it('keeps the length of a film whose frames are not whole hundredths', async () => {
    const frames = Array.from({ length: 30 }, () => frame(() => [9, 9, 9], 100 / 3));
    const time = controls(await encodeGif(frames, 32)).reduce((sum, { hundredths }) => sum + hundredths, 0);
    expect(time).toBe(100);
  });

  it('gives up colours and frames to fit, and says when nothing does', async () => {
    const frames = [noise(1), noise(2), noise(3), noise(4)];
    const full = await encodeGif(frames, 256);
    const small = await fitGif(frames, Math.round(full.length / 3));
    expect(small!.length).toBeLessThanOrEqual(full.length / 3);
    const time = controls(small!).reduce((sum, { hundredths }) => sum + hundredths, 0);
    expect(time).toBeGreaterThanOrEqual(25);
    expect(await fitGif(frames, 500)).toBeNull();
  });
});
