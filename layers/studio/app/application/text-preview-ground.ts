import { parseHexColor, type Rgb } from '../models/effects/effect-math';
import type { TextElementSettings } from '../models/scene-elements/text-element.domain';

/** What the text of the inspector's preview stands on: the surface of the dark or of the light theme. */
export type TextPreviewGround = 'dark' | 'light';

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [1, 1, 1];

const linear = (channel: number): number => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);

/** Relative luminance as WCAG defines it: 0 is black, 1 is white. */
const luminance = ([r, g, b]: Rgb): number => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** Contrast of two colours as WCAG defines it, from 1 (the same) to 21 (black on white). */
export const contrast = (a: Rgb, b: Rgb): number => {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
};

const over = ([r, g, b]: Rgb, opacity: number, ground: Rgb): Rgb => [
  r * opacity + ground[0] * (1 - opacity),
  g * opacity + ground[1] * (1 - opacity),
  b * opacity + ground[2] * (1 - opacity),
];

/**
 * The ground the text is easier to read on, whatever the theme of the page. A background of the text's own
 * counts as far as it covers the ground. The two surfaces are taken as black and white, which they almost
 * are. When the ground changes nothing it is dark, like the empty picture of a scene.
 */
export const textPreviewGround = (
  settings: Pick<TextElementSettings, 'color' | 'backgroundColor' | 'backgroundOpacity'>,
): TextPreviewGround => {
  const text = parseHexColor(settings.color);
  if (!text) {
    return 'dark';
  }
  const own = settings.backgroundColor ? parseHexColor(settings.backgroundColor) : null;
  const opacity = own ? Math.min(1, Math.max(0, settings.backgroundOpacity)) : 0;
  const readOn = (ground: Rgb) => contrast(text, over(own ?? ground, opacity, ground));
  return readOn(WHITE) > readOn(BLACK) ? 'light' : 'dark';
};
