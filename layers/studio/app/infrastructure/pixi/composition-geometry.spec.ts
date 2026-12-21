import { describe, expect, it } from 'vitest';

import { cropGhostRect } from './composition-geometry';

const source = { width: 400, height: 200 };
const rect = { x: 100, y: 50, width: 200, height: 100 };

describe('cropGhostRect', () => {
  it('lays the whole picture out around its cropped left half', () => {
    const ghost = cropGhostRect(source, { x: 0, y: 0, width: 200, height: 200 }, rect, false);
    expect(ghost).toMatchObject({ x: 100, y: 50, width: 400, height: 100, flipped: false });
  });

  it('puts the hidden part on the other side when the picture is mirrored', () => {
    const ghost = cropGhostRect(source, { x: 0, y: 0, width: 200, height: 200 }, rect, true);
    expect(ghost).toMatchObject({ x: -100, y: 50, width: 400, height: 100, flipped: true });
  });

  it('equals the rect when nothing is cropped', () => {
    const whole = { x: 0, y: 0, ...source };
    const plain = cropGhostRect(source, whole, rect, false);
    const mirrored = cropGhostRect(source, whole, rect, true);
    expect(plain).toMatchObject(rect);
    expect(mirrored).toMatchObject(rect);
  });
});
