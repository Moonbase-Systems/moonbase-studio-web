type SceneKeyNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

/** Scene keys of the Studio view: the director's scenes (rockets) and the orbit. Editable in the options. */
export type SceneShortcutActionId = `director.scene.${SceneKeyNumber}` | `director.orbit.${SceneKeyNumber}`;

/** Actions with a fixed binding. */
export type FixedShortcutActionId =
  | 'history.undo'
  | 'history.redo'
  | 'rename'
  | 'rename.commit'
  | 'rename.cancel'
  | 'reorder.up'
  | 'reorder.down'
  | 'selection.toggle'
  | 'selection.range'
  | 'document.save'
  | 'document.open'
  | 'layer.delete'
  | 'layer.duplicate'
  | 'scene.create'
  | 'scene.next'
  | 'scene.previous'
  | 'scene.toProgram'
  | 'audio.toggleMute'
  | 'audio.pushToTalk'
  | 'audio.pushToMute'
  | 'layer.toggleVisibility'
  | 'layer.toggleLock'
  | 'selection.all'
  | 'layer.nudgeLeft'
  | 'layer.nudgeRight'
  | 'layer.nudgeUp'
  | 'layer.nudgeDown'
  | 'layer.nudgeLeftCoarse'
  | 'layer.nudgeRightCoarse'
  | 'layer.nudgeUpCoarse'
  | 'layer.nudgeDownCoarse'
  | 'layer.toFront'
  | 'layer.toBack'
  | 'layer.group'
  | 'layer.ungroup'
  | 'plan.resetView';

/** Stable action ids — referenced by UI and keyboard-shortcuts config. */
export type ShortcutActionId = FixedShortcutActionId | SceneShortcutActionId;

export type ShortcutModifier = 'mod' | 'shift' | 'alt' | 'ctrl' | 'meta';

/**
 * `key` is matched against `KeyboardEvent.key`, `code` against `KeyboardEvent.code` (the physical key, so
 * Shift and the keyboard layout do not change it). A binding has exactly one of the two.
 */
export type ShortcutKeyBinding =
  | { key: string; code?: undefined; modifiers?: ShortcutModifier[] }
  | { code: string; key?: undefined; modifiers?: ShortcutModifier[] };

export type ShortcutPointerBinding = {
  modifiers: ShortcutModifier[];
};

export type ShortcutBinding =
  | { kind: 'key'; actionId: ShortcutActionId; binding: ShortcutKeyBinding }
  | { kind: 'pointer'; actionId: ShortcutActionId; binding: ShortcutPointerBinding };

export type ShortcutBindingsMap = Record<ShortcutActionId, ShortcutBinding[]>;
