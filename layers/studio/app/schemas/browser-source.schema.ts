import { z } from 'zod';

/** An http(s) address. Pages of this Studio's own origin are not browser layers any more. */
export const isBrowserPageUrl = (value: string): boolean => {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 2048 || /\s/.test(trimmed)) {
    return false;
  }
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
};

/** Address safe to assign to an iframe, or null when the layer has no usable address. */
export const resolveBrowserPageUrl = (value: string | undefined): string | null => {
  if (!value || !isBrowserPageUrl(value)) {
    return null;
  }
  return new URL(value.trim()).href;
};

export const browserPageUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => value === '' || isBrowserPageUrl(value), 'Browser URL must be empty or an http(s) address');

/**
 * Files from before browser layers took only web addresses may hold a path on this Studio's
 * origin, such as `/overlay/lab`. It loads as no address, so the layer keeps its place and size.
 * A `//host` address is not a path and stays refused. Commands use the strict schema above.
 */
export const storedBrowserPageUrlSchema = z.preprocess((value) => {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
      return '';
    }
  }
  return value;
}, browserPageUrlSchema);

/** Viewport for a new browser layer. An alert does not need a full-frame page. */
export const BROWSER_FRAME_SIZE = 500;

/**
 * Layout viewport of the loaded page. Overlay widgets are positioned on the project frame
 * (usually 1920×1080). A new layer stores 500×500 until an address is set, which would clip
 * those widgets, so an external page still at that default uses the project frame instead.
 */
export const browserPageViewport = (
  source: { url: string; width: number; height: number },
  video: { width: number; height: number },
): { width: number; height: number } => {
  const usesProjectFrame =
    resolveBrowserPageUrl(source.url) !== null &&
    source.width === BROWSER_FRAME_SIZE &&
    source.height === BROWSER_FRAME_SIZE &&
    video.width > 0 &&
    video.height > 0;
  if (usesProjectFrame) {
    return { width: video.width, height: video.height };
  }
  return { width: Math.max(source.width, 1), height: Math.max(source.height, 1) };
};

type CropFractions = { left: number; right: number; top: number; bottom: number };

/**
 * Places the cropped page inside the layer box without stretching it, the same way an image
 * uses contain. `a` and `d` are one scale; `tx`/`ty` centre that region and shift the trimmed edges out.
 */
export const browserCropPlacement = (
  box: { width: number; height: number },
  layout: { width: number; height: number },
  crop: CropFractions,
): { a: number; d: number; tx: number; ty: number } => {
  const visibleWidth = Math.max(1 - crop.left - crop.right, 1e-6);
  const visibleHeight = Math.max(1 - crop.top - crop.bottom, 1e-6);
  const pageWidth = layout.width * visibleWidth;
  const pageHeight = layout.height * visibleHeight;
  const scale = Math.min(box.width / pageWidth, box.height / pageHeight);
  const tx = (box.width - pageWidth * scale) / 2 - crop.left * layout.width * scale;
  const ty = (box.height - pageHeight * scale) / 2 - crop.top * layout.height * scale;
  return {
    a: scale,
    d: scale,
    tx: tx === 0 ? 0 : tx,
    ty: ty === 0 ? 0 : ty,
  };
};
