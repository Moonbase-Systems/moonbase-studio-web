/* Geometry of the hologram drawings, taken from the layout. Pure, so server and client agree. */

/** Numbers from `from` up to, but without, `to`. */
export const range = (from: number, to: number, step = 1): number[] =>
  Array.from({ length: Math.max(0, Math.ceil((to - from) / step)) }, (_, index) => from + index * step);

export const heroScanLines = () => range(40, 600, 40);

export const heroDiagonalPath = () =>
  range(150, 514, 52)
    .map((y) => `M96 ${y} L118 ${y + 52}`)
    .join(' ');

export const launchScanLines = () => range(40, 460, 40);

export const launchFanPath = () =>
  range(-7, 8)
    .map((i) => `M${400 + i * 3} 290 L${400 + i * 55} 460`)
    .join(' ');

export const launchDots = () =>
  range(0, 70).map((k) => ({
    /* Math.trunc, not floor: the layout rounds toward zero. */
    cx: 400 + Math.trunc(((((k * 73) % 400) - 200) * (((k * 37) % 160) + 20)) / 180),
    cy: 300 + ((k * 37) % 160),
  }));
