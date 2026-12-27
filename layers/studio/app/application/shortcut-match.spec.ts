import { describe, expect, it } from 'vitest';

import { KEYBOARD_SHORTCUT_BINDINGS } from '../config/keyboard-shortcuts';
import type { ShortcutKeyBinding, ShortcutPointerBinding } from '../models/shortcut.domain';
import { matchesShortcutKey, matchesShortcutPointer } from './shortcut-match';

const keyBinding = (actionId: string): ShortcutKeyBinding => {
  const item = KEYBOARD_SHORTCUT_BINDINGS.find((entry) => entry.kind === 'key' && entry.actionId === actionId);
  if (!item || item.kind !== 'key') {
    throw new Error(`Missing key binding for ${actionId}`);
  }
  return item.binding;
};

const pointerBinding = (actionId: string): ShortcutPointerBinding => {
  const item = KEYBOARD_SHORTCUT_BINDINGS.find((entry) => entry.kind === 'pointer' && entry.actionId === actionId);
  if (!item || item.kind !== 'pointer') {
    throw new Error(`Missing pointer binding for ${actionId}`);
  }
  return item.binding;
};

const keyboardEvent = (init: KeyboardEventInit): KeyboardEvent =>
  ({
    key: init.key ?? '',
    code: init.code ?? '',
    ctrlKey: init.ctrlKey ?? false,
    metaKey: init.metaKey ?? false,
    shiftKey: init.shiftKey ?? false,
    altKey: init.altKey ?? false,
  }) as KeyboardEvent;

const mouseEvent = (init: MouseEventInit): MouseEvent =>
  ({
    ctrlKey: init.ctrlKey ?? false,
    metaKey: init.metaKey ?? false,
    shiftKey: init.shiftKey ?? false,
    altKey: init.altKey ?? false,
  }) as MouseEvent;

describe('shortcut-match', () => {
  it('matches mod+z for undo', () => {
    expect(matchesShortcutKey(keyboardEvent({ key: 'z', ctrlKey: true }), keyBinding('history.undo'))).toBe(true);
  });

  it('matches meta+z for undo', () => {
    expect(matchesShortcutKey(keyboardEvent({ key: 'z', metaKey: true }), keyBinding('history.undo'))).toBe(true);
  });

  it('matches shift+arrow for reorder', () => {
    expect(matchesShortcutKey(keyboardEvent({ key: 'ArrowUp', shiftKey: true }), keyBinding('reorder.up'))).toBe(true);
  });

  it('matches mod+] / mod+[ for stack reorder', () => {
    expect(matchesShortcutKey(keyboardEvent({ key: ']', ctrlKey: true }), { key: ']', modifiers: ['mod'] })).toBe(true);
    expect(matchesShortcutKey(keyboardEvent({ key: '[', ctrlKey: true }), { key: '[', modifiers: ['mod'] })).toBe(true);
    expect(
      KEYBOARD_SHORTCUT_BINDINGS.some(
        (item) =>
          item.kind === 'key' &&
          item.actionId === 'reorder.up' &&
          item.binding.key === ']' &&
          item.binding.modifiers?.includes('mod'),
      ),
    ).toBe(true);
    expect(
      KEYBOARD_SHORTCUT_BINDINGS.some(
        (item) =>
          item.kind === 'key' &&
          item.actionId === 'reorder.down' &&
          item.binding.key === '[' &&
          item.binding.modifiers?.includes('mod'),
      ),
    ).toBe(true);
  });

  it('rejects F2 with shift held', () => {
    expect(matchesShortcutKey(keyboardEvent({ key: 'F2', shiftKey: true }), keyBinding('rename'))).toBe(false);
  });

  it('matches mod+click for selection toggle', () => {
    expect(matchesShortcutPointer(mouseEvent({ ctrlKey: true }), pointerBinding('selection.toggle'))).toBe(true);
  });

  it('matches Home for the plan reset, and only plain Home', () => {
    const binding = keyBinding('plan.resetView');
    expect(matchesShortcutKey(keyboardEvent({ key: 'Home' }), binding)).toBe(true);
    expect(matchesShortcutKey(keyboardEvent({ key: 'Home', shiftKey: true }), binding)).toBe(false);
    expect(matchesShortcutKey(keyboardEvent({ key: 'Home', ctrlKey: true }), binding)).toBe(false);
    expect(matchesShortcutKey(keyboardEvent({ key: 'Home', altKey: true }), binding)).toBe(false);
  });

  it('matches a physical key, and only with the exact modifiers', () => {
    expect(matchesShortcutKey(keyboardEvent({ code: 'Digit1', key: '1' }), { code: 'Digit1' })).toBe(true);
    expect(matchesShortcutKey(keyboardEvent({ code: 'Digit1', key: '!', shiftKey: true }), { code: 'Digit1' })).toBe(
      false,
    );
  });

  it('matches shift with a digit although the typed character differs', () => {
    const event = keyboardEvent({ code: 'Digit1', key: '!', shiftKey: true });
    expect(matchesShortcutKey(event, { code: 'Digit1', modifiers: ['shift'] })).toBe(true);
  });

  it('keeps the numeric keypad apart from the digit row', () => {
    expect(matchesShortcutKey(keyboardEvent({ code: 'Numpad1', key: '1' }), { code: 'Digit1' })).toBe(false);
  });

  it('keeps each key chord on one binding', () => {
    const seen = new Set<string>();
    for (const item of KEYBOARD_SHORTCUT_BINDINGS) {
      if (item.kind !== 'key') {
        continue;
      }
      const chord = `${[...(item.binding.modifiers ?? [])].sort().join('+')}:${item.binding.key}`;
      expect(seen.has(chord), chord).toBe(false);
      seen.add(chord);
    }
  });
});
