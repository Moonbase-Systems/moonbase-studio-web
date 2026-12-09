import { describe, expect, it } from 'vitest';

import { browserCaptureFrameRate } from './capture-rate.domain';

describe('browserCaptureFrameRate', () => {
  it('follows the source preview when it is faster than the program', () => {
    expect(browserCaptureFrameRate(60, 30)).toBe(60);
  });

  it('never feeds a recording fewer frames than the program writes', () => {
    expect(browserCaptureFrameRate(15, 30)).toBe(30);
    expect(browserCaptureFrameRate(30, 60)).toBe(60);
  });

  it('stays at or below 60', () => {
    expect(browserCaptureFrameRate(60, 120)).toBe(60);
  });
});
