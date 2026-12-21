import { describe, expect, it } from 'vitest';

import { DEFAULT_DIRECTOR_SETTINGS, type DirectorSettings } from '../models/studio.domain';
import { parseDecimal, ruleSetting, switchingChange, switchingValue, withRule } from './director-settings-view';

const settings = (analyses: DirectorSettings['analyses'] = {}): DirectorSettings => ({
  ...DEFAULT_DIRECTOR_SETTINGS,
  analyses,
});

describe('parseDecimal', () => {
  it('reads a comma, a dot and the typographic minus', () => {
    expect(parseDecimal('3,0')).toBe(3);
    expect(parseDecimal(' 0.15 ')).toBe(0.15);
    expect(parseDecimal('\u221240')).toBe(-40);
    expect(parseDecimal('-40')).toBe(-40);
  });

  it('gives null for anything else', () => {
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
    expect(parseDecimal('1,2,3')).toBeNull();
  });
});

describe('ruleSetting and withRule', () => {
  it('falls back to the defaults of Bridge', () => {
    expect(ruleSetting(settings(), 'speaker')).toEqual({ enabled: true, weight: 5 });
    expect(ruleSetting(settings(), 'shot')).toEqual({ enabled: true, weight: 3 });
    expect(ruleSetting(settings(), 'priority')).toEqual({ enabled: true, weight: 1 });
    expect(ruleSetting(settings(), 'occlusion')).toEqual({ enabled: true, weight: 5 });
    expect(ruleSetting(settings(), 'face')).toEqual({ enabled: true, weight: 3 });
  });

  it('turns the lens check off without touching the other keys', () => {
    expect(withRule(settings({ shot: { enabled: true, weight: 2 } }), 'occlusion', { enabled: false })).toEqual({
      shot: { enabled: true, weight: 2 },
      occlusion: { enabled: false, weight: 5 },
    });
  });

  it('keeps the other keys and fills in the rest of the rule', () => {
    expect(withRule(settings({ face: { enabled: true, weight: 1 } }), 'shot', { weight: 4 })).toEqual({
      face: { enabled: true, weight: 1 },
      shot: { enabled: true, weight: 4 },
    });
    expect(withRule(settings(), 'speaker', { weight: 9 }).speaker!.weight).toBe(5);
    expect(withRule(settings(), 'priority', { enabled: false })).toEqual({
      priority: { enabled: false, weight: 1 },
    });
  });
});

describe('switching fields', () => {
  it('shows seconds for the times', () => {
    const defaults = settings();
    expect(switchingValue(defaults, 'minShot')).toBe(3);
    expect(switchingValue(defaults, 'margin')).toBe(0.15);
    expect(switchingValue(defaults, 'hold')).toBe(1);
    expect(switchingValue(defaults, 'threshold')).toBe(-40);
  });

  it('clamps and rounds what was typed', () => {
    expect([0.2, 3.04, 99].map((value) => switchingChange('minShot', value))).toEqual([
      { minShotMs: 500 },
      { minShotMs: 3000 },
      { minShotMs: 60000 },
    ]);
    expect([1.5, 0.155].map((value) => switchingChange('margin', value))).toEqual([
      { switchMargin: 1 },
      { switchMargin: 0.16 },
    ]);
    expect([12, 0.25].map((value) => switchingChange('hold', value))).toEqual([
      { speakerHoldMs: 10000 },
      { speakerHoldMs: 300 },
    ]);
    expect([-80, 5, -39.6].map((value) => switchingChange('threshold', value))).toEqual([
      { speechThresholdDb: -60 },
      { speechThresholdDb: 0 },
      { speechThresholdDb: -40 },
    ]);
  });
});
