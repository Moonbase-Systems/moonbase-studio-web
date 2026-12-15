import { describe, expect, it } from 'vitest';

import { monitorGain } from './audio-engine';

describe('monitorGain', () => {
  it('opens the send only when the route wants it and the browser plays it', () => {
    expect(monitorGain(true, true)).toBe(1);
    expect(monitorGain(true, false)).toBe(0);
    expect(monitorGain(false, true)).toBe(0);
    expect(monitorGain(false, false)).toBe(0);
  });
});
