import { describe, expect, it } from 'vitest';

import { hotkeysState, hotkeysStateDefault } from '../models/bridge/examples.generated';
import {
  duplicateOf,
  GLOBAL_HOTKEY_DEFAULTS,
  GLOBAL_HOTKEY_GROUPS,
  globalHotkeyRows,
  hotkeyBindingsOf,
  hotkeyKeysFromEvent,
  hotkeyParts,
  hotkeyProblem,
  hotkeysChanged,
  withDefaultHotkeys,
  withHotkey,
} from './global-hotkeys-view';

const [lanes, orbit] = GLOBAL_HOTKEY_GROUPS.map((group) => group.actions) as [string[], string[]];
const press = (code: string, flags: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...flags,
});

describe('global hotkeys view', () => {
  it('has the same default list as Bridge', () => {
    expect(GLOBAL_HOTKEY_DEFAULTS).toEqual(hotkeyBindingsOf(hotkeysStateDefault.payload));
    expect([...lanes, ...orbit]).toEqual(GLOBAL_HOTKEY_DEFAULTS.map((binding) => binding.action));
  });

  it('names the pressed keys as Bridge does', () => {
    expect(hotkeyKeysFromEvent(press('Digit2', { metaKey: true, ctrlKey: true }))).toEqual({
      modifiers: ['ctrl', 'win'],
      code: 'Digit2',
    });
    expect(hotkeyKeysFromEvent(press('F13'))).toEqual({ modifiers: [], code: 'F13' });
    expect(hotkeyKeysFromEvent(press('ControlLeft', { ctrlKey: true }))).toBeNull();
  });

  it('refuses what Bridge refuses', () => {
    expect(hotkeyProblem({ modifiers: ['ctrl'], code: 'Numpad9' })).toBeNull();
    expect(hotkeyProblem({ modifiers: ['shift'], code: 'F24' })).toBeNull();
    expect(hotkeyProblem({ modifiers: [], code: 'F12' })).toBe('needs_modifier');
    expect(hotkeyProblem({ modifiers: ['shift'], code: 'KeyA' })).toBe('needs_modifier');
    expect(hotkeyProblem({ modifiers: ['ctrl'], code: 'F25' })).toBe('unknown_key');
    expect(hotkeyProblem({ modifiers: ['ctrl'], code: 'Space' })).toBe('unknown_key');
  });

  it('finds another action with the same keys in any order of modifiers', () => {
    const keys = { modifiers: ['alt' as const, 'ctrl' as const], code: 'Digit1' };
    expect(duplicateOf(GLOBAL_HOTKEY_DEFAULTS, keys, 'scene.2')).toBe('scene.1');
    expect(duplicateOf(GLOBAL_HOTKEY_DEFAULTS, keys, 'scene.1')).toBeNull();
  });

  it('changes one action and restores a group, freeing its keys elsewhere', () => {
    const one = GLOBAL_HOTKEY_DEFAULTS[0]!.keys;
    const moved = withHotkey(withHotkey(GLOBAL_HOTKEY_DEFAULTS, 'scene.1', null), 'orbit.1', one);
    expect(hotkeysChanged(moved, lanes)).toBe(true);
    const restored = withDefaultHotkeys(moved, lanes);
    expect(hotkeysChanged(restored, lanes)).toBe(false);
    expect(restored.some((binding) => binding.action === 'orbit.1')).toBe(false);
    expect(hotkeysChanged(GLOBAL_HOTKEY_DEFAULTS, orbit)).toBe(false);
  });

  it('lists every action and marks the keys another program holds only while turned on', () => {
    const rows = globalHotkeyRows(hotkeysState.payload, lanes);
    expect(rows.map((row) => row.action)).toEqual(lanes);
    expect(rows[0]?.taken).toBe(false);
    expect(globalHotkeyRows(hotkeysState.payload, orbit)[0]).toEqual({
      action: 'orbit.1',
      keys: { modifiers: [], code: 'F13' },
      taken: true,
    });
    const off = globalHotkeyRows(hotkeysStateDefault.payload, orbit);
    expect(off.every((row) => !row.taken && row.keys !== null)).toBe(true);
    expect(globalHotkeyRows({ enabled: true, bindings: [] }, ['scene.1'])).toEqual([
      { action: 'scene.1', keys: null, taken: false },
    ]);
  });

  it('spells the keys in a fixed order', () => {
    expect(hotkeyParts({ modifiers: ['win', 'shift', 'ctrl'], code: 'Numpad3' })).toEqual([
      'Ctrl',
      'Shift',
      'Win',
      'Num 3',
    ]);
  });
});
