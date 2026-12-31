import { describe, expect, it } from 'vitest';

import { editRecoveryCode, isRecoveryCode, recoveryCodeRest } from './commander-recovery-code';

/** Types the keys one after another at the end of the field. */
const type = (keys: string, from = '') =>
  [...keys].reduce((text, key) => editRecoveryCode(text, text + key, text.length + 1).text, from);

describe('recovery code field', () => {
  it('writes the dash itself, also when it is typed', () => {
    expect(type('407')).toBe('407');
    expect(type('4071')).toBe('4071-');
    expect(type('40719925')).toBe('4071-9925');
    expect(type('4071-9925')).toBe('4071-9925');
  });

  it('shows the dash in its place from the start', () => {
    expect(['', '40', '4071-', '4071-9925'].map((text) => text + recoveryCodeRest(text))).toEqual([
      '____-____',
      '40__-____',
      '4071-____',
      '4071-9925',
    ]);
  });

  it('takes a pasted code with a dash, with spaces or without them', () => {
    for (const text of ['4071-9925', '40719925', ' 4071 9925 ', '4071–9925']) {
      expect(editRecoveryCode('', text, text.length)).toEqual({ text: '4071-9925', caret: 9 });
    }
  });

  it('takes digits only, and no more than eight', () => {
    expect(type('4a0 7x1')).toBe('4071-');
    expect(type('407199251')).toBe('4071-9925');
    expect(editRecoveryCode('4071-9925', '40571-9925', 3)).toEqual({ text: '4071-9925', caret: 2 });
  });

  it('deletes over the dash', () => {
    expect(editRecoveryCode('4071-9', '4071-', 5)).toEqual({ text: '4071-', caret: 5 });
    expect(editRecoveryCode('4071-', '4071', 4)).toEqual({ text: '407', caret: 3 });
    expect(editRecoveryCode('4071-9925', '40719925', 4)).toEqual({ text: '4079-925', caret: 3 });
    expect(editRecoveryCode('4071-9925', '40719925', 4, true)).toEqual({ text: '4071-925', caret: 5 });
    expect(editRecoveryCode('4071-9925', '', 0)).toEqual({ text: '', caret: 0 });
  });

  it('keeps the caret at the digit that was changed', () => {
    expect(editRecoveryCode('4071-99', '40571-99', 3)).toEqual({ text: '4057-199', caret: 3 });
    expect(editRecoveryCode('4071-992', '471-992', 1)).toEqual({ text: '4719-92', caret: 1 });
  });

  it('knows a whole code', () => {
    expect(isRecoveryCode('4071-9925')).toBe(true);
    expect(isRecoveryCode('4071-992')).toBe(false);
  });
});
