import { describe, expect, it } from 'vitest';

import {
  bridgePreviewCaptionKey,
  parseRetryAfterMs,
  PREVIEW_BACKOFF_MS,
  previewRetryDelayMs,
} from './bridge-preview-retry';

const NOW = Date.parse('2026-12-11T12:00:00Z');

describe('bridge preview retry', () => {
  it('reads Retry-After as seconds or as a date', () => {
    expect(parseRetryAfterMs('1', NOW)).toBe(1000);
    expect(parseRetryAfterMs('0', NOW)).toBe(0);
    expect(parseRetryAfterMs(new Date(NOW + 3000).toUTCString(), NOW)).toBe(3000);
    expect(parseRetryAfterMs(new Date(NOW - 5000).toUTCString(), NOW)).toBe(0);
    expect(parseRetryAfterMs('soon', NOW)).toBeNull();
    expect(parseRetryAfterMs('', NOW)).toBeNull();
    expect(parseRetryAfterMs(null, NOW)).toBeNull();
    expect(parseRetryAfterMs('120', NOW)).toBe(30000);
  });

  it('opens a stream that showed pictures again soon, and backs off one that did not', () => {
    expect(previewRetryDelayMs({ kind: 'ended', hadFrames: true }, 7, NOW, 0)).toBe(500);
    expect(previewRetryDelayMs({ kind: 'ended', hadFrames: false }, 1, NOW, 0)).toBe(1000);
    expect(previewRetryDelayMs({ kind: 'ended', hadFrames: false }, 3, NOW, 0)).toBe(5000);
  });

  it('waits as long as a busy Bridge asks, or a second, plus up to half a second', () => {
    expect(previewRetryDelayMs({ kind: 'busy', retryAfter: '2' }, 1, NOW, 0)).toBe(2000);
    expect(previewRetryDelayMs({ kind: 'busy', retryAfter: null }, 1, NOW, 0)).toBe(1000);
    expect(previewRetryDelayMs({ kind: 'busy', retryAfter: null }, 1, NOW, 0.999)).toBe(1500);
    expect(previewRetryDelayMs({ kind: 'busy', retryAfter: 'garbage' }, 4, NOW, 0.5)).toBe(1250);
  });

  it('backs off a missing source up to ten seconds', () => {
    const delays = [1, 2, 3, 4, 5, 40].map((failures) => previewRetryDelayMs({ kind: 'missing' }, failures, NOW, 0.9));
    expect(delays).toEqual([...PREVIEW_BACKOFF_MS, 10000, 10000]);
  });

  it('waits ten seconds after a refusal', () => {
    expect(previewRetryDelayMs({ kind: 'refused', status: 403 }, 1, NOW, 0)).toBe(10000);
  });

  it('names why a preview has no picture yet', () => {
    expect(bridgePreviewCaptionKey('busy')).toBe('studio.preview.source.busy');
    expect(bridgePreviewCaptionKey('missing')).toBe('studio.preview.source.missing');
    expect(bridgePreviewCaptionKey('refused')).toBe('studio.preview.source.refused');
    for (const status of ['idle', 'connecting', 'retrying', 'live'] as const) {
      expect(bridgePreviewCaptionKey(status)).toBe('studio.preview.source.loading');
    }
  });
});
