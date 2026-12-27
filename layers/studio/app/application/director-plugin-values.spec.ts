import { describe, expect, it } from 'vitest';

import type { PluginField } from '../models/bridge/contract.generated';
import { podcastPlugin } from '../test-utils/director-demo';
import {
  cleanFieldValue,
  cleanPluginValues,
  parseDecimal,
  pluginText,
  pluginValueKey,
  snapToGrid,
} from './director-plugin-values';

const toggle: PluginField = { type: 'toggle', id: 'on', name: 'On', default: true };
const slider: PluginField = { type: 'slider', id: 'gain', name: 'G', min: 0, max: 1, step: 0.3, default: 0 };
const number: PluginField = { type: 'number', id: 'hold', name: 'H', min: 0, max: 10, default: 1.5 };
const select: PluginField = {
  type: 'select',
  id: 'style',
  name: 'S',
  default: 'calm',
  options: [
    { value: 'calm', name: 'Calm' },
    { value: 'lively', name: 'Lively' },
  ],
};

// The same cases as the tests of `bridge-director/src/values.rs`.
describe('cleanFieldValue', () => {
  it('takes the default without a stored value or with a wrong type', () => {
    for (const field of [toggle, slider, number, select]) {
      expect(cleanFieldValue(field, undefined)).toBe(field.default);
    }
    expect(cleanFieldValue(toggle, 1)).toBe(true);
    expect(cleanFieldValue(number, '4')).toBe(1.5);
    expect(cleanFieldValue(number, Number.NaN)).toBe(1.5);
    expect(cleanFieldValue(select, 'wild')).toBe('calm');
    expect(cleanFieldValue(select, 'lively')).toBe('lively');
  });

  it('clamps a number and moves a slider to the grid', () => {
    expect(cleanFieldValue(number, 99)).toBe(10);
    expect(cleanFieldValue(number, -1)).toBe(0);
    expect(cleanFieldValue(slider, 0.65)).toBe(0.6);
    // The grid does not reach `max`: stay on the last point inside.
    expect(cleanFieldValue(slider, 5)).toBe(0.9);
    expect(snapToGrid(3149, { min: 500, max: 20000, step: 100 })).toBe(3100);
    expect(snapToGrid(1e300, { min: 500, max: 20000, step: 100 })).toBe(20000);
  });
});

describe('cleanPluginValues', () => {
  it('gives every field of the manifest a value and drops unknown keys', () => {
    const values = cleanPluginValues(podcastPlugin, { minShotMs: 3149, 'face.enabled': false, gone: true });
    expect(values).toMatchObject({ minShotMs: 3100, 'face.enabled': false, 'speaker.thresholdDb': -40 });
    expect(values).not.toHaveProperty('gone');
    expect(Object.keys(values)).toHaveLength(
      podcastPlugin.fields!.length + podcastPlugin.tools!.reduce((sum, tool) => sum + tool.fields.length, 0),
    );
  });

  it('keys a field of a tool by the tool', () => {
    expect(pluginValueKey(null, 'a')).toBe('a');
    expect(pluginValueKey('face', 'a')).toBe('face.a');
  });
});

describe('pluginText', () => {
  it("takes the operator's language, then English, then any", () => {
    const text = { pl: 'Twarz', en: 'Face' };
    expect(pluginText(text, 'pl')).toBe('Twarz');
    expect(pluginText(text, 'pl-PL')).toBe('Twarz');
    expect(pluginText(text, 'de')).toBe('Face');
    expect(pluginText({ de: 'Gesicht' }, 'pl')).toBe('Gesicht');
    expect(pluginText('Face', 'pl')).toBe('Face');
    expect(pluginText(null, 'pl')).toBe('');
  });
});

describe('parseDecimal', () => {
  it('reads a comma and a minus sign, and nothing else as a number', () => {
    expect(parseDecimal('3,5')).toBe(3.5);
    expect(parseDecimal('\u221240')).toBe(-40);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('x')).toBeNull();
  });
});
