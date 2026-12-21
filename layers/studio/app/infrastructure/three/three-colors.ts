/** Colours the plan needs, as 0xRRGGBB. They come from the CSS variables of the design tokens. */
export type StudioPlanColors = {
  surface: number;
  line: number;
  onSurface: number;
  onSurfaceDim: number;
  accent: number;
};

/** Token values are written as "r g b" (e.g. `34 255 134`). Anything else gives `null`. */
export const rgbTripletToHex = (value: string): number | null => {
  const match = /^\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*$/.exec(value);
  if (!match) {
    return null;
  }
  const [r, g, b] = [match[1], match[2], match[3]].map(Number) as [number, number, number];
  if (r > 255 || g > 255 || b > 255) {
    return null;
  }
  return (r << 16) | (g << 8) | b;
};
