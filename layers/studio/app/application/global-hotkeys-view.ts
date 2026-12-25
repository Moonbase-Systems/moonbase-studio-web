import type {
  HotkeyBinding,
  HotkeyKeys,
  HotkeyModifier,
  HotkeysStatePayload,
} from '../models/bridge/contract.generated';
import type { ShortcutKeyBinding } from '../models/shortcut.domain';
import { bindingFromEvent, keyBindingParts } from './shortcut-bindings';

/** The global scene hotkeys of Bridge (contract 1.19). Studio keeps nothing of them itself. */

const NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/** `scene.N` is a scene of the director, `orbit.N` any other one. */
export const GLOBAL_HOTKEY_GROUPS = (['scene', 'orbit'] as const).map((group) => ({
  orbit: group === 'orbit',
  actions: NUMBERS.map((n) => `${group}.${n}`),
}));

/** The list Bridge starts with: `Ctrl+Alt+1…9` and `Ctrl+Alt+Shift+1…9`. */
export const GLOBAL_HOTKEY_DEFAULTS: HotkeyBinding[] = GLOBAL_HOTKEY_GROUPS.flatMap(({ orbit, actions }) =>
  actions.map((action, index) => ({
    action,
    keys: {
      modifiers: (orbit ? ['ctrl', 'alt', 'shift'] : ['ctrl', 'alt']) as HotkeyModifier[],
      code: `Digit${index + 1}`,
    },
  })),
);

const MODIFIERS: readonly HotkeyModifier[] = ['ctrl', 'alt', 'shift', 'win'];

/** A captured shortcut as Bridge names it: the Meta key is `win`, and it has no `mod`. */
export const hotkeyKeysFromBinding = (binding: ShortcutKeyBinding & { code: string }): HotkeyKeys => ({
  modifiers: MODIFIERS.filter((modifier) => binding.modifiers?.includes(modifier === 'win' ? 'meta' : modifier)),
  code: binding.code,
});

/** The keys a press stands for, or `null` while only a modifier is down. */
export const hotkeyKeysFromEvent = (event: Parameters<typeof bindingFromEvent>[0]): HotkeyKeys | null => {
  const binding = bindingFromEvent(event);
  return binding?.code === undefined ? null : hotkeyKeysFromBinding(binding);
};

const KNOWN_CODE = /^(?:Digit\d|Key[A-Z]|F(?:[1-9]|1\d|2[0-4])|Numpad\d)$/;
/** These may stand without Ctrl, Alt or Win. */
const BARE_CODE = /^F(?:1[3-9]|2[0-4])$/;

/** Why Bridge would refuse the keys. The same rules, checked before sending. */
export const hotkeyProblem = (keys: HotkeyKeys): 'needs_modifier' | 'unknown_key' | null => {
  if (!KNOWN_CODE.test(keys.code)) {
    return 'unknown_key';
  }
  const held = keys.modifiers.some((modifier) => modifier !== 'shift');
  return held || BARE_CODE.test(keys.code) ? null : 'needs_modifier';
};

/** Order and repeats of the modifiers do not matter. */
const sameKeys = (a: HotkeyKeys, b: HotkeyKeys): boolean =>
  a.code === b.code && MODIFIERS.every((modifier) => a.modifiers.includes(modifier) === b.modifiers.includes(modifier));

/** The other action that already has the keys. */
export const duplicateOf = (bindings: HotkeyBinding[], keys: HotkeyKeys, exceptAction: string): string | null =>
  bindings.find((binding) => binding.action !== exceptAction && sameKeys(binding.keys, keys))?.action ?? null;

/**
 * A binding of `hotkeys.state` with `systemKeys` of contract 1.22: the keys the system assigned,
 * as text for display only. Linux sends it, Windows does not.
 *
 * TODO(STU-66): remove this type once the generated `HotkeyBindingState` has `systemKeys`.
 */
export type HotkeyBindingStateWithSystemKeys = HotkeysStatePayload['bindings'][number] & {
  systemKeys?: string | null;
};

/** The list without the states, as `hotkeys.set` takes it. */
export const hotkeyBindingsOf = (state: HotkeysStatePayload): HotkeyBinding[] =>
  state.bindings.map(({ action, keys }) => ({ action, keys }));

/** The list with new keys for one action; `null` leaves it without a hotkey. */
export const withHotkey = (bindings: HotkeyBinding[], action: string, keys: HotkeyKeys | null): HotkeyBinding[] => {
  const others = bindings.filter((binding) => binding.action !== action);
  return keys ? [...others, { action, keys }] : others;
};

/** Defaults for the actions. Another action holding one of these keys is left without a hotkey. */
export const withDefaultHotkeys = (bindings: HotkeyBinding[], actions: string[]): HotkeyBinding[] => {
  const restored = GLOBAL_HOTKEY_DEFAULTS.filter((binding) => actions.includes(binding.action));
  const kept = bindings.filter(
    (binding) => !actions.includes(binding.action) && !restored.some((other) => sameKeys(other.keys, binding.keys)),
  );
  return [...kept, ...restored];
};

/** True when one of the actions differs from its default. */
export const hotkeysChanged = (bindings: HotkeyBinding[], actions: string[]): boolean =>
  actions.some((action) => {
    const current = bindings.find((binding) => binding.action === action);
    const fallback = GLOBAL_HOTKEY_DEFAULTS.find((binding) => binding.action === action);
    return !current || !fallback || !sameKeys(current.keys, fallback.keys);
  });

export type GlobalHotkeyRow = {
  action: string;
  keys: HotkeyKeys | null;
  /** The keys the system assigned instead of saying yes or no to ours (Linux), else `null`. */
  systemKeys: string | null;
  /** The system's keys read differently from the asked ones. */
  assignedBySystem: boolean;
  /**
   * Turned on, and the keys do not work. `taken`: another program holds them (Windows).
   * `unassigned`: the system has given the action no keys (Linux).
   */
  problem: 'taken' | 'unassigned' | null;
};

/**
 * One row per action, in the given order, whatever order Bridge keeps.
 * `linux`: Bridge runs on Linux, where the system assigns the keys.
 */
export const globalHotkeyRows = (state: HotkeysStatePayload, actions: string[], linux = false): GlobalHotkeyRow[] =>
  actions.map((action) => {
    const binding: HotkeyBindingStateWithSystemKeys | undefined = state.bindings.find((item) => item.action === action);
    const systemKeys = binding?.systemKeys?.trim() || null;
    const refused = state.enabled && binding?.registered === false;
    return {
      action,
      keys: binding?.keys ?? null,
      systemKeys,
      assignedBySystem: systemKeys !== null && systemKeys !== hotkeyParts(binding?.keys ?? NO_KEYS).join('+'),
      problem: refused ? (linux ? 'unassigned' : 'taken') : null,
    };
  });

const NO_KEYS: HotkeyKeys = { modifiers: [], code: '' };

/** `['Ctrl', 'Alt', '1']`. */
export const hotkeyParts = (keys: HotkeyKeys): string[] => [
  ...MODIFIERS.filter((modifier) => keys.modifiers.includes(modifier)).map(
    (modifier) => modifier.charAt(0).toUpperCase() + modifier.slice(1),
  ),
  ...keyBindingParts({ code: keys.code }),
];
