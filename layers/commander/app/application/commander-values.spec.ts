import { describe, expect, it } from 'vitest';

import { dbText, moveValue, panText, scaleOf } from './commander-values';

describe('commander values', () => {
  it('puts 0 dB at three quarters of the fader and the ends at the limits', () => {
    const fader = scaleOf('fader', null);
    expect([0, 0.5, 0.75, 1].map(fader.toValue)).toEqual([-60, -12, 0, 12]);
    expect([-60, -12, 0, 12].map(fader.toPosition)).toEqual([0, 0.5, 0.75, 1]);
  });

  it('comes back to the same value from its position', () => {
    for (const name of ['fader', 'master', 'pan', 'trim'] as const) {
      const scale = scaleOf(name, null);
      for (let part = 0; part <= 1; part += 0.05) {
        const value = scale.toValue(part);
        expect(scale.toValue(scale.toPosition(value))).toBeCloseTo(value, 1);
      }
    }
  });

  it('keeps a value inside the range of the mapping', () => {
    for (const curve of ['linear', 'audio'] as const) {
      const scale = scaleOf('fader', { min: -2000, max: 0, step: 100, curve });
      expect(scale.toValue(0)).toBe(-20);
      expect(scale.toValue(1)).toBe(0);
      expect(moveValue(scale, -0.5, { type: 'steps', steps: 3 })).toBe(0);
      expect(moveValue(scale, -10, { type: 'steps', steps: -2 })).toBe(-12);
    }
  });

  it('writes values as the mixer does', () => {
    expect([dbText(-6), dbText(3.5), dbText(0)]).toEqual(['-6.0 dB', '+3.5 dB', '0.0 dB']);
    expect([panText(-0.5), panText(0), panText(1)]).toEqual(['L 50', 'C', 'R 100']);
  });
});
