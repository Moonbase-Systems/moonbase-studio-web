/** How the middle panel shows the editor preview (Pixi) and Program from Bridge. */
export type MonitorLayout = 'preview' | 'program' | 'split' | 'pip';

export const MONITOR_LAYOUTS: readonly MonitorLayout[] = ['preview', 'program', 'split', 'pip'];

/** What one pane of the middle panel shows. */
export type MonitorPane = 'preview' | 'program';

/** Where each pane goes. `inset` is the small window in the bottom right corner. */
export type MonitorSlots = {
  /** Panes side by side, left to right. One pane fills the panel. */
  main: MonitorPane[];
  inset: MonitorPane | null;
};

export const isMonitorLayout = (value: unknown): value is MonitorLayout =>
  typeof value === 'string' && (MONITOR_LAYOUTS as readonly string[]).includes(value);

/**
 * The panes for `layout`. Without Program from Bridge only the preview is there, whatever the
 * operator chose. `swapped` puts Program in the large slot of the picture in picture.
 */
export const monitorSlots = (layout: MonitorLayout, programAvailable: boolean, swapped: boolean): MonitorSlots => {
  if (!programAvailable) {
    return { main: ['preview'], inset: null };
  }
  switch (layout) {
    case 'program':
      return { main: ['program'], inset: null };
    case 'split':
      return { main: ['preview', 'program'], inset: null };
    case 'pip':
      return swapped ? { main: ['program'], inset: 'preview' } : { main: ['preview'], inset: 'program' };
    default:
      return { main: ['preview'], inset: null };
  }
};

/** The longer side of the smallest picture one can still work on, in rem: 320 px, a sixth of Full HD. */
export const PICTURE_MIN_SIDE = 32;

/** The height, in rem, below which the panel of the picture does not shrink: `aspect` is width over height. */
export const pictureMinHeight = (aspect: number): number =>
  aspect > 1 && Number.isFinite(aspect) ? PICTURE_MIN_SIDE / aspect : PICTURE_MIN_SIDE;

/**
 * The small window of the picture in picture, as fractions of the panel: `x` and `y` of its top
 * left corner, `w` its width. Its height follows the Program frame.
 */
export type InsetBox = { x: number; y: number; w: number };

/** Smallest and largest width of the small window, as a fraction of the panel. */
export const INSET_MIN_WIDTH = 0.15;
export const INSET_MAX_WIDTH = 0.6;

/** Bottom right, a third of the panel wide. */
export const DEFAULT_INSET: InsetBox = { x: 1, y: 1, w: 0.3 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Keeps the small window inside the panel and within its size limits. `panelAspect` and
 * `frameAspect` are width over height of the panel and of the Program frame.
 */
export const clampInset = (box: InsetBox, panelAspect: number, frameAspect: number): InsetBox => {
  const safePanel = panelAspect > 0 && Number.isFinite(panelAspect) ? panelAspect : 16 / 9;
  const safeFrame = frameAspect > 0 && Number.isFinite(frameAspect) ? frameAspect : 16 / 9;
  // A window as tall as the panel is the widest that still fits.
  const tallest = safeFrame / safePanel;
  const w = clamp(
    Number.isFinite(box.w) ? box.w : DEFAULT_INSET.w,
    INSET_MIN_WIDTH,
    Math.min(INSET_MAX_WIDTH, tallest),
  );
  const h = (w * safePanel) / safeFrame;
  return {
    w,
    x: clamp(Number.isFinite(box.x) ? box.x : 1, 0, 1 - w),
    y: clamp(Number.isFinite(box.y) ? box.y : 1, 0, Math.max(0, 1 - h)),
  };
};

/** The small window moved by `dx` and `dy`, fractions of the panel. */
export const moveInset = (box: InsetBox, dx: number, dy: number, panelAspect: number, frameAspect: number) =>
  clampInset({ ...box, x: box.x + dx, y: box.y + dy }, panelAspect, frameAspect);

/** The small window made `dw` wider (or narrower) from its bottom right corner. */
export const resizeInset = (box: InsetBox, dw: number, panelAspect: number, frameAspect: number) =>
  clampInset({ ...box, w: box.w + dw }, panelAspect, frameAspect);

/** A stored small window, or `null` when the value is not one. */
export const parseInsetBox = (value: unknown): InsetBox | null => {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const { x, y, w } = value as Record<string, unknown>;
  return typeof x === 'number' && typeof y === 'number' && typeof w === 'number' ? { x, y, w } : null;
};
