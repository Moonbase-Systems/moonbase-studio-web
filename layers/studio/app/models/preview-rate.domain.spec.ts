import { describe, expect, it } from 'vitest';

import { automaticPreviewFrameRate, effectivePreviewFrameRate } from './preview-rate.domain';

describe('bridge preview frame rate', () => {
  it('stays at the standard 30 for a 30, a 60, and a faster program', () => {
    expect(automaticPreviewFrameRate(30)).toBe(30);
    expect(automaticPreviewFrameRate(60)).toBe(30);
    expect(automaticPreviewFrameRate(120)).toBe(30);
    expect(automaticPreviewFrameRate(29.97)).toBe(30);
  });

  it('uses 15 only for a slow program, and a manual choice ignores the program rate', () => {
    expect(automaticPreviewFrameRate(15)).toBe(15);
    expect(effectivePreviewFrameRate(null, 60)).toBe(30);
    expect(effectivePreviewFrameRate(60, 30)).toBe(60);
    expect(effectivePreviewFrameRate(15, 60)).toBe(15);
    expect(effectivePreviewFrameRate(undefined, 60)).toBe(30);
  });
});
