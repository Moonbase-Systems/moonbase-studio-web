import { describe, expect, it } from 'vitest';

import { KEYBOARD_SHORTCUT_BINDINGS, SCENE_SHORTCUT_DEFAULTS } from '../config/keyboard-shortcuts';
import {
  ariaKeyShortcut,
  bindingFromEvent,
  browserMayTake,
  conflictingAction,
  EDITABLE_ACTIONS,
  effectiveBindings,
  keyBindingParts,
  parseStoredOverrides,
  sameKeyBinding,
  sceneActionId,
  sceneShortcutHit,
  sceneShortcutOf,
  serializeOverrides,
} from './shortcut-bindings';

const all = [...KEYBOARD_SHORTCUT_BINDINGS, ...SCENE_SHORTCUT_DEFAULTS];
const press = (init: Partial<KeyboardEvent>) =>
  ({ code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...init }) as KeyboardEvent;

describe('shortcut-bindings', () => {
  it('reads the scene number of an action', () => {
    expect(sceneShortcutOf('director.scene.3')).toEqual({ orbit: false, n: 3 });
    expect(sceneShortcutOf('director.orbit.9')).toEqual({ orbit: true, n: 9 });
    expect(sceneShortcutOf('history.undo')).toBeNull();
  });

  it('names a scene action only for 1 to 9', () => {
    expect(sceneActionId(true, 1)).toBe('director.orbit.1');
    expect(sceneActionId(false, 0)).toBeNull();
    expect(sceneActionId(false, 10)).toBeNull();
    expect(sceneActionId(false, 1.5)).toBeNull();
  });

  it('finds the scene a key press asks for', () => {
    expect(sceneShortcutHit(all, press({ code: 'Digit4', key: '4' }))).toEqual({ orbit: false, n: 4 });
    expect(sceneShortcutHit(all, press({ code: 'Digit1', key: '!', shiftKey: true }))).toEqual({ orbit: true, n: 1 });
    expect(sceneShortcutHit(all, press({ code: 'Home', key: 'Home' }))).toBeNull();
    expect(sceneShortcutHit(all, press({ code: 'Digit4', ctrlKey: true }))).toBeNull();
  });

  it('lets the operator change the 18 scene actions only', () => {
    expect(EDITABLE_ACTIONS.size).toBe(18);
    expect(EDITABLE_ACTIONS.has('history.undo')).toBe(false);
    expect(SCENE_SHORTCUT_DEFAULTS.map((item) => item.actionId).sort()).toEqual([...EDITABLE_ACTIONS].sort());
  });

  it('replaces a default with the override, or drops it', () => {
    const changed = effectiveBindings([], SCENE_SHORTCUT_DEFAULTS, {
      'director.scene.1': { code: 'KeyQ' },
      'director.scene.2': null,
    });
    expect(changed.filter((item) => item.actionId === 'director.scene.1')).toEqual([
      { kind: 'key', actionId: 'director.scene.1', binding: { code: 'KeyQ' } },
    ]);
    expect(changed.some((item) => item.actionId === 'director.scene.2')).toBe(false);
    expect(effectiveBindings([], SCENE_SHORTCUT_DEFAULTS, {})).toEqual(SCENE_SHORTCUT_DEFAULTS);
  });

  it('keeps the stored overrides through a round trip', () => {
    const overrides = { 'director.scene.1': { code: 'F1' }, 'director.orbit.2': null };
    expect(parseStoredOverrides(serializeOverrides(overrides))).toEqual(overrides);
  });

  it('skips stored values it does not know', () => {
    for (const stored of [
      null,
      'not json',
      '[]',
      '"text"',
      '{"history.undo":{"code":"KeyQ"}}',
      '{"director.scene.1":{"key":"q"}}',
      '{"director.scene.1":["KeyQ"]}',
      '{"director.scene.1":{"code":"KeyQ","modifiers":["hyper"]}}',
      '{"director.scene.1":{"code":""}}',
    ]) {
      expect(parseStoredOverrides(stored), String(stored)).toEqual({});
    }
  });

  it('compares a key binding with a code binding', () => {
    expect(sameKeyBinding({ key: 'z', modifiers: ['mod'] }, { code: 'KeyZ', modifiers: ['ctrl'] })).toBe(true);
    expect(sameKeyBinding({ key: 'z', modifiers: ['mod'] }, { code: 'KeyZ', modifiers: ['meta'] })).toBe(true);
    expect(sameKeyBinding({ key: ']' }, { code: 'BracketRight' })).toBe(true);
    expect(sameKeyBinding({ key: 'z' }, { code: 'KeyZ', modifiers: ['shift'] })).toBe(false);
  });

  it('finds the action that holds a combination', () => {
    expect(conflictingAction(all, { code: 'Digit1', modifiers: ['shift'] }, 'director.scene.1')).toBe(
      'director.orbit.1',
    );
    expect(conflictingAction(all, { code: 'Home' }, 'director.scene.1')).toBe('plan.resetView');
    expect(conflictingAction(all, { code: 'KeyZ', modifiers: ['ctrl'] }, 'director.scene.1')).toBe('history.undo');
    expect(conflictingAction(all, { code: 'Digit1' }, 'director.scene.1')).toBeNull();
  });

  it('reads a binding from a key press and waits out a lone modifier', () => {
    expect(bindingFromEvent(press({ code: 'Digit4', ctrlKey: true, shiftKey: true }))).toEqual({
      code: 'Digit4',
      modifiers: ['ctrl', 'shift'],
    });
    expect(bindingFromEvent(press({ code: 'KeyQ' }))).toEqual({ code: 'KeyQ' });
    expect(bindingFromEvent(press({ code: 'ShiftLeft', shiftKey: true }))).toBeNull();
    expect(bindingFromEvent(press({ code: 'MetaRight', metaKey: true }))).toBeNull();
    expect(bindingFromEvent(press({ code: '' }))).toBeNull();
    expect(bindingFromEvent(press({ code: 'Unidentified' }))).toBeNull();
  });

  it('warns about combinations the browser may take', () => {
    expect(browserMayTake({ code: 'Digit1', modifiers: ['ctrl'] })).toBe(true);
    expect(browserMayTake({ code: 'KeyW', modifiers: ['meta'] })).toBe(true);
    expect(browserMayTake({ code: 'F5' })).toBe(true);
    expect(browserMayTake({ code: 'Digit1' })).toBe(false);
    expect(browserMayTake({ code: 'Digit1', modifiers: ['ctrl', 'alt'] })).toBe(false);
  });

  it('names the keys of a binding', () => {
    expect(keyBindingParts({ code: 'Digit1', modifiers: ['shift'] })).toEqual(['Shift', '1']);
    expect(keyBindingParts({ code: 'F5', modifiers: ['alt', 'ctrl'] })).toEqual(['Ctrl', 'Alt', 'F5']);
    expect(keyBindingParts({ code: 'KeyA' })).toEqual(['A']);
    expect(keyBindingParts({ code: 'Numpad5' })).toEqual(['Num 5']);
    expect(ariaKeyShortcut({ code: 'Digit1', modifiers: ['shift'] })).toBe('Shift+1');
    expect(ariaKeyShortcut({ code: 'KeyA', modifiers: ['ctrl'] })).toBe('Control+A');
  });
});
