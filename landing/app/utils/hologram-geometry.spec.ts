import { describe, expect, it } from 'vitest';

import { heroDiagonalPath, heroScanLines, launchDots, launchFanPath, launchScanLines } from './hologram-geometry';

describe('hologram geometry', () => {
  it('places the dots like the layout does', () => {
    const dots = launchDots();
    expect(dots).toHaveLength(70);
    expect(dots[0]).toEqual({ cx: 378, cy: 300 });
    expect(dots[1]).toEqual({ cx: 360, cy: 337 });
    expect(dots[4]).toEqual({ cx: 485, cy: 448 });
    expect(dots[69]).toEqual({ cx: 435, cy: 453 });
  });

  it('draws the scan lines of both drawings', () => {
    expect(heroScanLines()).toHaveLength(14);
    expect(heroScanLines().at(-1)).toBe(560);
    expect(launchScanLines().at(-1)).toBe(440);
  });

  it('draws the braces of the tower and the fan', () => {
    expect(heroDiagonalPath().match(/M/g)).toHaveLength(7);
    expect(launchFanPath().startsWith('M379 290 L15 460')).toBe(true);
  });
});
