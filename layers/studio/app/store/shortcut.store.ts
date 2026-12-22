import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import {
  conflictingAction,
  EDITABLE_ACTIONS,
  effectiveBindings,
  parseStoredOverrides,
  sameKeyBinding,
  serializeOverrides,
  SHORTCUT_STORAGE_KEY,
  type ShortcutOverrides,
} from '../application/shortcut-bindings';
import { matchesShortcutKey, matchesShortcutPointer } from '../application/shortcut-match';
import { KEYBOARD_SHORTCUT_BINDINGS, SCENE_SHORTCUT_DEFAULTS } from '../config/keyboard-shortcuts';
import type { ShortcutActionId, ShortcutKeyBinding } from '../models/shortcut.domain';

const readOverrides = (): ShortcutOverrides => {
  if (import.meta.server) {
    return {};
  }
  try {
    return parseStoredOverrides(localStorage.getItem(SHORTCUT_STORAGE_KEY));
  } catch {
    // A private window keeps the shortcuts only for this page.
    return {};
  }
};

const without = (overrides: ShortcutOverrides, actionIds: ShortcutActionId[]): ShortcutOverrides =>
  Object.fromEntries(
    Object.entries(overrides).filter(([actionId]) => !actionIds.includes(actionId as ShortcutActionId)),
  );

const defaultBindingOf = (actionId: ShortcutActionId): ShortcutKeyBinding | null => {
  const item = SCENE_SHORTCUT_DEFAULTS.find((entry) => entry.actionId === actionId);
  return item?.kind === 'key' ? item.binding : null;
};

export const useShortcutStore = defineStore(STORE_KEYS.SHORTCUTS, () => {
  /** Shortcuts of this computer. Not returned, so no server state can hydrate over them. */
  const overrides = ref<ShortcutOverrides>(readOverrides());
  const bindings = computed(() =>
    effectiveBindings(KEYBOARD_SHORTCUT_BINDINGS, SCENE_SHORTCUT_DEFAULTS, overrides.value),
  );

  watch(overrides, (value) => {
    try {
      localStorage.setItem(SHORTCUT_STORAGE_KEY, serializeOverrides(value));
    } catch {
      // A private window keeps the shortcuts only for this page.
    }
  });

  function matchesKey(event: KeyboardEvent, actionId: ShortcutActionId): boolean {
    return bindings.value.some(
      (item) => item.kind === 'key' && item.actionId === actionId && matchesShortcutKey(event, item.binding),
    );
  }

  function matchesPointer(event: MouseEvent, actionId: ShortcutActionId): boolean {
    return bindings.value.some(
      (item) => item.kind === 'pointer' && item.actionId === actionId && matchesShortcutPointer(event, item.binding),
    );
  }

  function bindingOf(actionId: ShortcutActionId): ShortcutKeyBinding | null {
    for (const item of bindings.value) {
      if (item.kind === 'key' && item.actionId === actionId) {
        return item.binding;
      }
    }
    return null;
  }

  function conflictOf(candidate: ShortcutKeyBinding, except: ShortcutActionId): ShortcutActionId | null {
    return conflictingAction(bindings.value, candidate, except);
  }

  /** Only the changes against the defaults are kept. */
  function setBinding(
    actionId: ShortcutActionId,
    binding: ShortcutKeyBinding | null,
  ): { ok: true } | { ok: false; conflict: ShortcutActionId } {
    if (!EDITABLE_ACTIONS.has(actionId)) {
      throw new Error(`Shortcut of ${actionId} is not editable`);
    }
    const conflict = binding ? conflictOf(binding, actionId) : null;
    if (conflict) {
      return { ok: false, conflict };
    }
    const fallback = defaultBindingOf(actionId);
    overrides.value =
      binding && fallback && sameKeyBinding(binding, fallback)
        ? without(overrides.value, [actionId])
        : { ...overrides.value, [actionId]: binding };
    return { ok: true };
  }

  /** Back to the defaults. Another action that took one of these defaults is left without a shortcut. */
  function resetBindings(actionIds: ShortcutActionId[]): void {
    const next = without(overrides.value, actionIds);
    const restored = actionIds.map(defaultBindingOf).filter((binding) => binding !== null);
    for (const [actionId, binding] of Object.entries(next) as [ShortcutActionId, ShortcutKeyBinding | null][]) {
      if (binding && restored.some((other) => sameKeyBinding(binding, other))) {
        next[actionId] = null;
      }
    }
    overrides.value = next;
  }

  /** True when one of the actions differs from its default. */
  function isChanged(actionIds: ShortcutActionId[]): boolean {
    return actionIds.some((actionId) => overrides.value[actionId] !== undefined);
  }

  return {
    bindings,
    matchesKey,
    matchesPointer,
    bindingOf,
    conflictOf,
    setBinding,
    resetBindings,
    isChanged,
  };
});
