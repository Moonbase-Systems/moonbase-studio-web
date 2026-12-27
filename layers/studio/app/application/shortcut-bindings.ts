import type {
  SceneShortcutActionId,
  ShortcutActionId,
  ShortcutBinding,
  ShortcutKeyBinding,
  ShortcutModifier,
} from '../models/shortcut.domain';
import { matchesShortcutKey } from './shortcut-match';

export const SHORTCUT_STORAGE_KEY = 'moonbase.studio.shortcuts.v1';

const SCENE_ACTION = /^director\.(scene|orbit)\.([1-9])$/;

export const sceneShortcutOf = (actionId: ShortcutActionId): { orbit: boolean; n: number } | null => {
  const match = SCENE_ACTION.exec(actionId);
  return match ? { orbit: match[1] === 'orbit', n: Number(match[2]) } : null;
};

export const sceneActionId = (orbit: boolean, n: number): SceneShortcutActionId | null => {
  const id = `director.${orbit ? 'orbit' : 'scene'}.${n}`;
  return SCENE_ACTION.test(id) ? (id as SceneShortcutActionId) : null;
};

/** The scene a key press asks for: the first scene action it matches. */
export const sceneShortcutHit = (
  bindings: ShortcutBinding[],
  event: KeyboardEvent,
): { orbit: boolean; n: number } | null => {
  for (const item of bindings) {
    const scene = item.kind === 'key' ? sceneShortcutOf(item.actionId) : null;
    if (item.kind === 'key' && scene && matchesShortcutKey(event, item.binding)) {
      return scene;
    }
  }
  return null;
};

/** Actions whose binding the operator may change. */
export const EDITABLE_ACTIONS: ReadonlySet<ShortcutActionId> = new Set(
  [false, true].flatMap((orbit) =>
    [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => sceneActionId(orbit, n) as SceneShortcutActionId),
  ),
);

/** Changes against the defaults. `null` is "no shortcut". */
export type ShortcutOverrides = Partial<Record<ShortcutActionId, ShortcutKeyBinding | null>>;

export const effectiveBindings = (
  fixed: ShortcutBinding[],
  defaults: ShortcutBinding[],
  overrides: ShortcutOverrides,
): ShortcutBinding[] => {
  const kept = [...fixed, ...defaults].filter((item) => item.kind !== 'key' || overrides[item.actionId] === undefined);
  const changed = Object.entries(overrides).flatMap(([actionId, binding]): ShortcutBinding[] =>
    binding ? [{ kind: 'key', actionId: actionId as ShortcutActionId, binding }] : [],
  );
  return [...kept, ...changed];
};

const MODIFIERS: ReadonlySet<string> = new Set<ShortcutModifier>(['mod', 'shift', 'alt', 'ctrl', 'meta']);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const parseBinding = (value: unknown): ShortcutKeyBinding | null => {
  if (!isRecord(value) || 'key' in value || typeof value.code !== 'string' || value.code === '') {
    return null;
  }
  if (value.modifiers === undefined) {
    return { code: value.code };
  }
  const { modifiers } = value;
  if (!Array.isArray(modifiers) || !modifiers.every((item) => typeof item === 'string' && MODIFIERS.has(item))) {
    return null;
  }
  return { code: value.code, modifiers: modifiers as ShortcutModifier[] };
};

/** What `localStorage` holds. Anything unknown is skipped, nothing throws. */
export const parseStoredOverrides = (stored: string | null): ShortcutOverrides => {
  let data: unknown;
  try {
    data = JSON.parse(stored ?? '{}');
  } catch {
    return {};
  }
  const overrides: ShortcutOverrides = {};
  if (!isRecord(data)) {
    return overrides;
  }
  for (const actionId of EDITABLE_ACTIONS) {
    if (!Object.hasOwn(data, actionId)) {
      continue;
    }
    const binding = data[actionId] === null ? null : parseBinding(data[actionId]);
    if (binding !== null || data[actionId] === null) {
      overrides[actionId] = binding;
    }
  }
  return overrides;
};

export const serializeOverrides = (overrides: ShortcutOverrides): string => JSON.stringify(overrides);

/** `code` of a `key` binding, so the two kinds compare. */
const PUNCTUATION_CODES: Record<string, string> = {
  '`': 'Backquote',
  '\\': 'Backslash',
  '[': 'BracketLeft',
  ']': 'BracketRight',
};

const codesOf = (binding: ShortcutKeyBinding): string[] => {
  if (binding.code !== undefined) {
    return [binding.code];
  }
  const { key } = binding;
  if (key.length === 1) {
    const upper = key.toUpperCase();
    return PUNCTUATION_CODES[key] ? [PUNCTUATION_CODES[key]] : [`Key${upper}`, `Digit${upper}`];
  }
  // Arrows, Enter, Escape, Delete, Home and the F keys have the same name in both.
  return [key];
};

/** The modifier sets a binding answers to: `mod` is Ctrl or Meta. */
const modifierSets = (binding: ShortcutKeyBinding): string[] => {
  const modifiers = binding.modifiers ?? [];
  const names = (mod: 'ctrl' | 'meta') =>
    [...new Set(modifiers.map((item) => (item === 'mod' ? mod : item)))].sort().join('+');
  return [names('ctrl'), names('meta')];
};

export const sameKeyBinding = (a: ShortcutKeyBinding, b: ShortcutKeyBinding): boolean => {
  const codes = codesOf(b);
  const sets = modifierSets(b);
  return codesOf(a).some((code) => codes.includes(code)) && modifierSets(a).some((set) => sets.includes(set));
};

export const conflictingAction = (
  bindings: ShortcutBinding[],
  candidate: ShortcutKeyBinding,
  except: ShortcutActionId,
): ShortcutActionId | null =>
  bindings.find((item) => item.kind === 'key' && item.actionId !== except && sameKeyBinding(item.binding, candidate))
    ?.actionId ?? null;

const MODIFIER_CODE = /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$/;

/** The binding a key press stands for, or `null` while only a modifier is down. */
export const bindingFromEvent = (
  event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>,
): ShortcutKeyBinding | null => {
  if (!event.code || event.code === 'Unidentified' || MODIFIER_CODE.test(event.code)) {
    return null;
  }
  const modifiers: ShortcutModifier[] = [];
  if (event.ctrlKey) {
    modifiers.push('ctrl');
  }
  if (event.altKey) {
    modifiers.push('alt');
  }
  if (event.shiftKey) {
    modifiers.push('shift');
  }
  if (event.metaKey) {
    modifiers.push('meta');
  }
  return modifiers.length > 0 ? { code: event.code, modifiers } : { code: event.code };
};

const keyName = (binding: ShortcutKeyBinding): string => {
  const code = binding.code ?? binding.key;
  const numpad = /^Numpad(\d)$/.exec(code);
  if (numpad) {
    return `Num ${numpad[1]}`;
  }
  return /^(?:Digit|Key)(.)$/.exec(code)?.[1] ?? code;
};

/** Combinations the browser often keeps for itself. */
export const browserMayTake = (binding: ShortcutKeyBinding): boolean => {
  const modifiers = binding.modifiers ?? [];
  const name = keyName(binding).toUpperCase();
  if (name === 'F5' || name === 'F11' || name === 'F12') {
    return true;
  }
  const command = modifiers.some((item) => item === 'ctrl' || item === 'meta' || item === 'mod');
  return command && !modifiers.includes('alt') && /^[0-9TWNR]$/.test(name);
};

const MODIFIER_ORDER = [
  { names: ['ctrl', 'mod'], label: 'Ctrl', aria: 'Control' },
  { names: ['alt'], label: 'Alt', aria: 'Alt' },
  { names: ['shift'], label: 'Shift', aria: 'Shift' },
  { names: ['meta'], label: 'Meta', aria: 'Meta' },
] as const;

const usedModifiers = (binding: ShortcutKeyBinding) =>
  MODIFIER_ORDER.filter((entry) => entry.names.some((name) => binding.modifiers?.includes(name)));

export const keyBindingParts = (binding: ShortcutKeyBinding): string[] => [
  ...usedModifiers(binding).map((entry) => entry.label),
  keyName(binding),
];

/** The value of `aria-keyshortcuts`. */
export const ariaKeyShortcut = (binding: ShortcutKeyBinding): string =>
  [...usedModifiers(binding).map((entry) => entry.aria), keyName(binding)].join('+');
