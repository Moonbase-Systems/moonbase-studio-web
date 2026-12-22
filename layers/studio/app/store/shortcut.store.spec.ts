import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import { SHORTCUT_STORAGE_KEY } from '../application/shortcut-bindings';
import { useShortcutStore } from './shortcut.store';

const press = (init: Partial<KeyboardEvent>) =>
  ({
    key: '',
    code: '',
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...init,
  }) as KeyboardEvent;

describe('useShortcutStore', () => {
  const stored = new Map<string, string>();

  beforeEach(() => {
    stored.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('matches configured undo and pointer bindings', () => {
    const store = useShortcutStore();
    expect(store.matchesKey(press({ key: 'z', ctrlKey: true }), 'history.undo')).toBe(true);
    expect(store.matchesPointer(press({ shiftKey: true }) as unknown as MouseEvent, 'selection.range')).toBe(true);
  });

  it('starts with the digits for the scenes', () => {
    const store = useShortcutStore();
    expect(store.matchesKey(press({ code: 'Digit2', key: '2' }), 'director.scene.2')).toBe(true);
    expect(store.matchesKey(press({ code: 'Digit2', key: '@', shiftKey: true }), 'director.orbit.2')).toBe(true);
  });

  it('refuses a combination another action holds', () => {
    const store = useShortcutStore();
    expect(store.setBinding('director.scene.2', { code: 'F2' })).toEqual({ ok: false, conflict: 'rename' });
    expect(store.bindingOf('director.scene.2')).toEqual({ code: 'Digit2' });
  });

  it('changes a shortcut and keeps it on this computer', async () => {
    const store = useShortcutStore();
    expect(store.setBinding('director.scene.2', { code: 'KeyQ' })).toEqual({ ok: true });
    await nextTick();
    expect(store.matchesKey(press({ code: 'Digit2' }), 'director.scene.2')).toBe(false);
    expect(store.matchesKey(press({ code: 'KeyQ' }), 'director.scene.2')).toBe(true);
    expect(stored.get(SHORTCUT_STORAGE_KEY)).toBe('{"director.scene.2":{"code":"KeyQ"}}');

    setActivePinia(createPinia());
    expect(useShortcutStore().bindingOf('director.scene.2')).toEqual({ code: 'KeyQ' });
  });

  it('switches a shortcut off and restores the default', async () => {
    const store = useShortcutStore();
    store.setBinding('director.scene.2', null);
    expect(store.matchesKey(press({ code: 'Digit2' }), 'director.scene.2')).toBe(false);
    expect(store.isChanged(['director.scene.2'])).toBe(true);
    store.resetBindings(['director.scene.2']);
    await nextTick();
    expect(store.matchesKey(press({ code: 'Digit2' }), 'director.scene.2')).toBe(true);
    expect(store.isChanged(['director.scene.2'])).toBe(false);
    expect(stored.get(SHORTCUT_STORAGE_KEY)).toBe('{}');
  });

  it('keeps no change for a binding equal to the default', () => {
    const store = useShortcutStore();
    store.setBinding('director.scene.2', { code: 'KeyQ' });
    store.setBinding('director.scene.2', { code: 'Digit2' });
    expect(store.isChanged(['director.scene.2'])).toBe(false);
  });

  it('takes a restored default away from the action that borrowed it', () => {
    const store = useShortcutStore();
    store.setBinding('director.scene.1', { code: 'KeyQ' });
    store.setBinding('director.orbit.1', { code: 'Digit1' });
    store.resetBindings(['director.scene.1']);
    expect(store.bindingOf('director.scene.1')).toEqual({ code: 'Digit1' });
    expect(store.bindingOf('director.orbit.1')).toBeNull();
  });

  it('does not let a fixed shortcut change', () => {
    expect(() => useShortcutStore().setBinding('history.undo', { code: 'KeyQ' })).toThrow();
  });
});
