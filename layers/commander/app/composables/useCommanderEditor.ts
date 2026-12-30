import { fitText, LIMITS } from '@moonbase/commander-protocol';
import { computed, inject, type InjectionKey, onScopeDispose, provide, reactive, ref, shallowRef, watch } from 'vue';

import { useStudioSessionStore } from '../../../studio/app/store/studio-session.store';
import { ACTIONS } from '../application/commander-actions';
import {
  actionFits,
  findFace,
  findMapping,
  gesturesOf,
  newActionFor,
  withFace,
  withFollowingFace,
  withMapping,
  withoutMapping,
} from '../application/commander-profile-edits';
import { targetChoices, targetName } from '../application/commander-targets';
import { type CommanderControl, controlKey } from '../models/commander-device.domain';
import type {
  CommanderAction,
  CommanderActionKind,
  CommanderGesture,
  CommanderKeyFace,
  CommanderMapping,
} from '../models/commander-profile.domain';
import { useCommanderStore } from '../store/commander.store';
import { useCommanderProfileStore } from '../store/commander-profile.store';

/** What the middle of the view shows: the picture of the set, or the layout of the 7 inch screen. */
export type CommanderArea = 'set' | 'screen';
/** `versions`: the software of the modules. `licences`: the parts of others in it. `start`: the start of the device and its demo. */
export type CommanderPage = 'versions' | 'licences' | 'start';
export type CommanderPanel = 'control' | 'profile' | 'device';

/** How long a control stays lit after the hand has left it. */
const TOUCH_MS = 400;

/** What the person has open in the Commander view: the chosen control, its gesture and the page of each deck. */
function createCommanderEditor() {
  const { t } = useI18n();
  const commander = useCommanderStore();
  const profiles = useCommanderProfileStore();
  const studio = useStudioSessionStore();

  const selected = shallowRef<CommanderControl | null>(null);
  const gesture = ref<CommanderGesture>('press');
  /** A touch on the device chooses the control here. */
  const listening = ref(false);
  /** The open tab of the side panel. */
  const panel = ref<CommanderPanel>('control');
  const area = ref<CommanderArea>('set');
  /** A page about the whole set that is open instead of its controls. */
  const page = ref<CommanderPage | null>(null);
  /** What waits for an answer about unsaved changes. */
  const waiting = shallowRef<(() => unknown) | null>(null);
  const pages = reactive<Record<string, number>>({});
  const touched = reactive(new Map<string, ReturnType<typeof setTimeout>>());

  const isDeck = (moduleUid: string) =>
    commander.device?.modules.some(({ uid, type }) => uid === moduleUid && type === 'deck') ?? false;
  /** Only the keys of a deck have pages. */
  const pageOf = (control: CommanderControl) => (isDeck(control.moduleUid) ? (pages[control.moduleUid] ?? 0) : 0);

  /** What the control says. Without a label of its own it is the name of the action. */
  const labelOf = (mapping: CommanderMapping | null): string =>
    mapping ? mapping.label || t(`commander.action.${mapping.action.kind}`) : '';

  const mappingOf = (control: CommanderControl, of: CommanderGesture): CommanderMapping | null =>
    profiles.draft && findMapping(profiles.draft, { control, page: pageOf(control), gesture: of });

  const place = computed(
    () => selected.value && { control: selected.value, page: pageOf(selected.value), gesture: gesture.value },
  );
  const mapping = computed(() => selected.value && mappingOf(selected.value, gesture.value));

  const faceOf = (control: CommanderControl): CommanderKeyFace | null =>
    profiles.draft && control.kind === 'key' ? findFace(profiles.draft, control, pageOf(control)) : null;
  const face = computed(() => selected.value && faceOf(selected.value));
  /** The key with a screen that is open now, as text. `null` for every other control. */
  const facePlace = computed(() => {
    const control = selected.value;
    return control?.kind === 'key' && isDeck(control.moduleUid) ? `${controlKey(control)}:${pageOf(control)}` : null;
  });
  /** The first action of the open key gives its screen the label, the color and an icon. */
  const keyMapping = computed(
    () => selected.value && (mappingOf(selected.value, 'press') ?? mappingOf(selected.value, 'hold')),
  );
  const keyAction = computed(() => keyMapping.value?.action ?? null);
  const keyLabel = computed(() => labelOf(keyMapping.value));

  type FacePlace = Pick<CommanderKeyFace, 'control' | 'page'>;
  /** Changes the screen of the key that is open now, also later, when another one is open. */
  function faceSetter() {
    const control = selected.value;
    if (!control || facePlace.value === null) {
      return null;
    }
    const at: FacePlace = { control, page: pageOf(control) };
    const profileId = profiles.draft?.id;
    return (change: (place: FacePlace, before: CommanderKeyFace | null) => CommanderKeyFace | null) => {
      if (profiles.draft?.id === profileId) {
        profiles.edit((profile) => withFace(profile, at, change(at, findFace(profile, at.control, at.page))));
      }
    };
  }
  const setFace = (next: CommanderKeyFace | null) => faceSetter()?.(() => next);

  function select(control: CommanderControl, wanted?: CommanderGesture) {
    selected.value = control;
    panel.value = 'control';
    area.value = 'set';
    const possible = gesturesOf(control.kind);
    gesture.value =
      wanted ?? possible.find((candidate) => mappingOf(control, candidate)) ?? possible[0] ?? gesture.value;
  }

  /** The label a mapping gets until the person writes another one: the target, or the name of the action. */
  const autoLabel = (action: CommanderAction) =>
    ACTIONS[action.kind].namedByDevice
      ? ''
      : fitText(targetName(action, studio.project) ?? t(`commander.action.${action.kind}`), LIMITS.label);

  function setMapping(changes: Partial<CommanderMapping>) {
    const at = place.value;
    const before = mapping.value;
    const action = changes.action ?? before?.action;
    if (!at || !action) {
      return;
    }
    const written = before !== null && before.label !== '' && before.label !== autoLabel(before.action);
    const label = changes.label ?? (written ? before.label : autoLabel(action));
    profiles.edit((profile) => withFollowingFace(profile, withMapping(profile, at, { ...changes, action, label }), at));
  }

  /** Puts an action on a control, on the first gesture that can do it. `false`: none can. */
  function assign(kind: CommanderActionKind, control = selected.value): boolean {
    if (!control) {
      return false;
    }
    const possible = gesturesOf(control.kind).filter((candidate) => actionFits(kind, candidate));
    const chosen = possible.includes(gesture.value) ? gesture.value : possible[0];
    if (!chosen) {
      return false;
    }
    select(control, chosen);
    const [first] = targetChoices(kind, studio.project);
    const { target } = ACTIONS[kind];
    const kept = target !== 'none' && mapping.value && ACTIONS[mapping.value.action.kind].target === target;
    setMapping({
      action: kept ? { ...mapping.value!.action, kind } : newActionFor(kind, chosen, first?.id),
      range: null,
    });
    return true;
  }

  /** Runs what would lose the draft, after the person has decided about it. */
  function guard(next: () => unknown) {
    if (profiles.dirty) {
      waiting.value = next;
    } else {
      next();
    }
  }

  async function answer(save: boolean) {
    const next = waiting.value;
    waiting.value = null;
    if (save) {
      const result = await profiles.save();
      if (!result.ok) {
        return;
      }
    } else {
      profiles.discard();
    }
    next?.();
  }

  function clear() {
    const at = place.value;
    if (at) {
      profiles.edit((profile) => withoutMapping(profile, at));
    }
  }

  const stopEvents = commander.onControlEvent((event) => {
    const key = controlKey(event.control);
    const before = touched.get(key);
    clearTimeout(before);
    touched.set(
      key,
      setTimeout(() => touched.delete(key), TOUCH_MS),
    );
    // The first event of a touch is enough: a fader sends tens of them.
    if (listening.value && before === undefined) {
      select(event.control);
    }
  });

  // The picture turns the page with the deck.
  watch(
    () => commander.device?.keyPages,
    (keyPages) => {
      for (const [uid, { page }] of Object.entries(keyPages ?? {})) {
        pages[uid] = page;
      }
    },
    { immediate: true },
  );

  // A module that is gone takes the choice with it.
  watch(
    () => commander.device?.modules,
    (modules) => {
      if (selected.value && !modules?.some(({ uid }) => uid === selected.value?.moduleUid)) {
        selected.value = null;
      }
    },
  );

  onScopeDispose(() => {
    stopEvents();
    touched.forEach(clearTimeout);
  });

  return {
    selected,
    gesture,
    listening,
    panel,
    area,
    page,
    waiting,
    guard,
    answer,
    pages,
    touched,
    mapping,
    pageOf,
    mappingOf,
    labelOf,
    faceOf,
    face,
    facePlace,
    keyAction,
    keyLabel,
    faceSetter,
    setFace,
    select,
    setMapping,
    assign,
    clear,
  };
}

export type CommanderEditor = ReturnType<typeof createCommanderEditor>;

const EDITOR_KEY: InjectionKey<CommanderEditor> = Symbol('commander-editor');

/** Call once, in the Commander view. */
export function provideCommanderEditor(): CommanderEditor {
  const editor = createCommanderEditor();
  provide(EDITOR_KEY, editor);
  return editor;
}

export function useCommanderEditor(): CommanderEditor {
  const editor = inject(EDITOR_KEY);
  if (!editor) {
    throw new Error('useCommanderEditor() needs provideCommanderEditor() above it');
  }
  return editor;
}
