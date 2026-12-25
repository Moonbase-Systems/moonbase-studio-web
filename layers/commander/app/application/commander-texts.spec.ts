import { describe, expect, it } from 'vitest';

import en from '../../../../i18n/locales/en/commander.json';
import pl from '../../../../i18n/locales/pl/commander.json';
import { AUDIO_EFFECT_TYPES } from '../../../studio/app/models/audio-effect.domain';
import { ACTIONS } from './commander-actions';
import { effectParameters } from './commander-values';

const keysOf = (value: unknown, path = ''): string[] =>
  typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([key, inner]) => keysOf(inner, `${path}.${key}`))
    : [path];

describe('texts of the Commander view', () => {
  it('has the same texts in both languages', () => {
    expect(keysOf(pl)).toEqual(keysOf(en));
  });

  it('names every action, its group and its target', () => {
    for (const [kind, { group, target }] of Object.entries(ACTIONS)) {
      expect(pl.commander.action).toHaveProperty(kind);
      expect(pl.commander.group).toHaveProperty(group);
      if (target !== 'none') {
        expect(pl.commander.target).toHaveProperty(target);
      }
    }
  });

  it('names every parameter of an effect', () => {
    for (const name of AUDIO_EFFECT_TYPES.flatMap(effectParameters)) {
      expect(pl.commander.parameter).toHaveProperty(name);
    }
  });
});
