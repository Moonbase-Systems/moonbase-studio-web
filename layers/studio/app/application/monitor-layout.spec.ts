import { describe, expect, it } from 'vitest';

import {
  clampInset,
  DEFAULT_INSET,
  INSET_MAX_WIDTH,
  INSET_MIN_WIDTH,
  isMonitorLayout,
  monitorSlots,
  moveInset,
  parseInsetBox,
  pictureMinHeight,
  resizeInset,
} from './monitor-layout';

describe('monitor layout', () => {
  it('shows only the preview without Program from Bridge', () => {
    for (const layout of ['preview', 'program', 'split', 'pip'] as const) {
      expect(monitorSlots(layout, false, true)).toEqual({ main: ['preview'], inset: null });
    }
  });

  it('places the panes for each layout', () => {
    expect(monitorSlots('preview', true, false)).toEqual({ main: ['preview'], inset: null });
    expect(monitorSlots('program', true, false)).toEqual({ main: ['program'], inset: null });
    expect(monitorSlots('split', true, false)).toEqual({ main: ['preview', 'program'], inset: null });
  });

  it('swaps the large and the small window of the picture in picture', () => {
    expect(monitorSlots('pip', true, false)).toEqual({ main: ['preview'], inset: 'program' });
    expect(monitorSlots('pip', true, true)).toEqual({ main: ['program'], inset: 'preview' });
    // Swapping matters only for the picture in picture.
    expect(monitorSlots('split', true, true)).toEqual({ main: ['preview', 'program'], inset: null });
  });

  it('keeps the longer side of the smallest picture the same for every frame', () => {
    expect(pictureMinHeight(16 / 9)).toBeCloseTo(18);
    expect(pictureMinHeight(4 / 3)).toBeCloseTo(24);
    expect(pictureMinHeight(1)).toBe(32);
    expect(pictureMinHeight(9 / 16)).toBe(32);
  });

  it('accepts only known layouts from storage', () => {
    expect(isMonitorLayout('pip')).toBe(true);
    expect(isMonitorLayout('grid')).toBe(false);
    expect(isMonitorLayout(null)).toBe(false);
  });

  it('puts the default small window in the bottom right corner', () => {
    // A 16:9 window in a 16:9 panel: a third wide is a third tall.
    const box = clampInset(DEFAULT_INSET, 16 / 9, 16 / 9);
    expect(box.w).toBeCloseTo(0.3);
    expect(box.x).toBeCloseTo(0.7);
    expect(box.y).toBeCloseTo(0.7);
  });

  it('moves the small window but never out of the panel', () => {
    const start = { x: 0.2, y: 0.2, w: 0.3 };
    expect(moveInset(start, 0.1, 0.05, 16 / 9, 16 / 9)).toEqual({ x: 0.30000000000000004, y: 0.25, w: 0.3 });
    const pushed = moveInset(start, 5, -5, 16 / 9, 16 / 9);
    expect(pushed.x).toBeCloseTo(0.7);
    expect(pushed.y).toBe(0);
  });

  it('keeps the width between its limits and the window within the panel height', () => {
    const start = { x: 0, y: 0, w: 0.3 };
    expect(resizeInset(start, -1, 16 / 9, 16 / 9).w).toBe(INSET_MIN_WIDTH);
    expect(resizeInset(start, 1, 16 / 9, 16 / 9).w).toBe(INSET_MAX_WIDTH);
    // A wide, low panel: a 16:9 window may be at most as tall as the panel.
    const low = resizeInset(start, 1, 4, 16 / 9);
    expect(low.w).toBeCloseTo(16 / 9 / 4);
  });

  it('reads back only a stored window with numbers', () => {
    expect(parseInsetBox({ x: 0.1, y: 0.2, w: 0.3 })).toEqual({ x: 0.1, y: 0.2, w: 0.3 });
    expect(parseInsetBox({ x: '1', y: 0, w: 0 })).toBeNull();
    expect(parseInsetBox(null)).toBeNull();
  });
});
