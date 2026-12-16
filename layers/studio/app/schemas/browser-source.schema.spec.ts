import { describe, expect, it } from 'vitest';

import {
  browserCropPlacement,
  browserPageUrlSchema,
  browserPageViewport,
  resolveBrowserPageUrl,
  storedBrowserPageUrlSchema,
} from './browser-source.schema';

describe('browser page url', () => {
  it('accepts an empty address and http and https addresses', () => {
    expect(browserPageUrlSchema.safeParse('https://example.com/page').success).toBe(true);
    expect(browserPageUrlSchema.safeParse('http://example.com/page').success).toBe(true);
    expect(browserPageUrlSchema.safeParse('').success).toBe(true);
    expect(resolveBrowserPageUrl('https://example.com/page')).toBe('https://example.com/page');
    expect(resolveBrowserPageUrl('http://example.com/page')).toBe('http://example.com/page');
    expect(resolveBrowserPageUrl('')).toBeNull();
  });

  it('refuses a path on this Studio origin', () => {
    expect(browserPageUrlSchema.safeParse('/overlay/lab').success).toBe(false);
    expect(browserPageUrlSchema.safeParse('/').success).toBe(false);
    expect(resolveBrowserPageUrl('/overlay/lab')).toBeNull();
  });

  it('reads a stored path as no address and keeps the other stored values', () => {
    expect(storedBrowserPageUrlSchema.parse('/overlay/lab')).toBe('');
    expect(storedBrowserPageUrlSchema.parse('  /overlay/lab?x=1')).toBe('');
    expect(storedBrowserPageUrlSchema.parse('https://example.com/page')).toBe('https://example.com/page');
    expect(storedBrowserPageUrlSchema.parse('')).toBe('');
    expect(storedBrowserPageUrlSchema.safeParse('//evil.example').success).toBe(false);
    expect(storedBrowserPageUrlSchema.safeParse('not-a-url').success).toBe(false);
  });

  it('shifts a cropped page so the visible part fills the layer', () => {
    expect(
      browserCropPlacement(
        { width: 200, height: 100 },
        { width: 200, height: 100 },
        { left: 0, right: 0, top: 0, bottom: 0 },
      ),
    ).toEqual({
      a: 1,
      d: 1,
      tx: 0,
      ty: 0,
    });
    expect(
      browserCropPlacement(
        { width: 150, height: 100 },
        { width: 200, height: 100 },
        { left: 0.25, right: 0, top: 0, bottom: 0 },
      ),
    ).toEqual({
      a: 1,
      d: 1,
      tx: -50,
      ty: 0,
    });
    expect(
      browserCropPlacement(
        { width: 200, height: 100 },
        { width: 100, height: 100 },
        { left: 0, right: 0, top: 0, bottom: 0 },
      ),
    ).toEqual({
      a: 1,
      d: 1,
      tx: 50,
      ty: 0,
    });
  });

  it('uses the project frame for an external overlay that is still the small default', () => {
    const video = { width: 1920, height: 1080 };
    expect(
      browserPageViewport({ url: 'https://streamelements.com/overlay/a/b', width: 500, height: 500 }, video),
    ).toEqual({
      width: 1920,
      height: 1080,
    });
    expect(browserPageViewport({ url: '', width: 500, height: 500 }, video)).toEqual({
      width: 500,
      height: 500,
    });
    expect(
      browserPageViewport({ url: 'https://streamlabs.com/alert-box/v3/demo', width: 800, height: 600 }, video),
    ).toEqual({
      width: 800,
      height: 600,
    });
  });

  it('rejects addresses that are not a page', () => {
    expect(browserPageUrlSchema.safeParse('not-a-url').success).toBe(false);
    expect(browserPageUrlSchema.safeParse('javascript:alert(1)').success).toBe(false);
    expect(browserPageUrlSchema.safeParse('//evil.example').success).toBe(false);
    expect(resolveBrowserPageUrl('not-a-url')).toBeNull();
  });
});
