import { defineStore } from 'pinia';
import { computed, shallowRef, watch } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import type { CommanderProfile, CommanderRefusal, CommanderResult } from '../models/commander-profile.domain';
import { useCommanderStore } from './commander.store';

/** Steps the person can take back before the save. */
const UNDO_STEPS = 50;

export type ProfileStatus =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'saving' }
  /** The profile changed on the device while it was edited here. The person chooses. */
  | { kind: 'conflict' }
  | { kind: 'failed'; reason: CommanderRefusal };

/**
 * The active profile of the device, and the draft the person edits. The controls work by the saved
 * profile until the draft is saved, so a mistake in the editor cannot change a key on air.
 */
export const useCommanderProfileStore = defineStore(STORE_KEYS.COMMANDER_PROFILE, () => {
  const commander = useCommanderStore();
  /** As the device has it. Studio steers by this one. */
  const saved = shallowRef<CommanderProfile | null>(null);
  const draft = shallowRef<CommanderProfile | null>(null);
  const status = shallowRef<ProfileStatus>({ kind: 'none' });
  const past = shallowRef<CommanderProfile[]>([]);
  const future = shallowRef<CommanderProfile[]>([]);
  /** The device the draft belongs to: it outlives a lost cable. */
  let draftDevice: string | null = null;
  /** The running write. The list of profiles can come before its answer. */
  let writing: Promise<unknown> | null = null;

  const dirty = computed(() => draft.value !== saved.value && draft.value !== null);
  const canUndo = computed(() => past.value.length > 0);
  const canRedo = computed(() => future.value.length > 0);

  /** The active profile as the device lists it. */
  const listed = computed(() => {
    const { device } = commander;
    const info = device?.profiles.find(({ id }) => id === device.activeProfileId);
    return device && info ? { ...info, device: device.uid } : null;
  });

  const open = (profile: CommanderProfile | null) => {
    draft.value = profile;
    past.value = [];
    future.value = [];
  };

  async function load(id: number, keepDraft: boolean) {
    status.value = { kind: 'loading' };
    const result = await commander.readProfile(id);
    if (listed.value?.id !== id) {
      return;
    }
    if (!result.ok) {
      status.value = { kind: 'failed', reason: result.reason };
      return;
    }
    saved.value = result.value;
    if (!keepDraft) {
      open(result.value);
      status.value = { kind: 'ready' };
      return;
    }
    status.value = draft.value?.revision === result.value.revision ? { kind: 'ready' } : { kind: 'conflict' };
  }

  function edit(change: (before: CommanderProfile) => CommanderProfile) {
    const before = draft.value;
    const next = before && change(before);
    if (!next || next === before) {
      return;
    }
    past.value = [...past.value, before].slice(-UNDO_STEPS);
    future.value = [];
    draft.value = next;
  }

  function undo() {
    const before = past.value.at(-1);
    if (before && draft.value) {
      future.value = [draft.value, ...future.value];
      past.value = past.value.slice(0, -1);
      draft.value = before;
    }
  }

  function redo() {
    const [next, ...rest] = future.value;
    if (next && draft.value) {
      past.value = [...past.value, draft.value];
      future.value = rest;
      draft.value = next;
    }
  }

  function discard() {
    open(saved.value);
    if (saved.value) {
      status.value = { kind: 'ready' };
    }
  }

  /** Writes the draft to the device. From then on the controls work by it. */
  async function save(): Promise<CommanderResult> {
    const sent = draft.value;
    if (!sent || status.value.kind === 'saving') {
      return { ok: false, reason: 'failed' };
    }
    if (!dirty.value) {
      return { ok: true, value: undefined };
    }
    status.value = { kind: 'saving' };
    const running = commander.writeProfile(sent);
    writing = running;
    const result = await running;
    writing = null;
    if (!result.ok) {
      status.value = result.reason === 'conflict' ? { kind: 'conflict' } : { kind: 'failed', reason: result.reason };
      return result;
    }
    const revision = result.value;
    const stored = { ...sent, revision };
    saved.value = stored;
    // Edits made during the write stay in the draft, over the new revision.
    draft.value = draft.value === sent || !draft.value ? stored : { ...draft.value, revision };
    past.value = past.value.map((step) => ({ ...step, revision }));
    future.value = future.value.map((step) => ({ ...step, revision }));
    status.value = { kind: 'ready' };
    return { ok: true, value: undefined };
  }

  /** `draft`: the draft goes over the version of the device. `device`: the draft is lost. */
  async function resolveConflict(keep: 'draft' | 'device') {
    const onDevice = listed.value;
    if (!onDevice || !draft.value) {
      return;
    }
    if (keep === 'device') {
      await load(onDevice.id, false);
      return;
    }
    draft.value = { ...draft.value, revision: onDevice.revision };
    await save();
  }

  /** Writes a new profile and makes it the active one. */
  async function create(next: CommanderProfile): Promise<CommanderResult> {
    const result = await commander.writeProfile({ ...next, revision: 0 });
    return result.ok ? commander.activateProfile(next.id) : result;
  }

  watch(
    listed,
    async (now) => {
      if (!now) {
        saved.value = null;
        status.value = { kind: 'none' };
        if (past.value.length === 0) {
          open(null);
        }
        return;
      }
      await writing;
      const current = listed.value;
      if (current?.id !== now.id || current.revision !== now.revision || current.device !== now.device) {
        return;
      }
      if (saved.value?.id === now.id && saved.value.revision === now.revision && draftDevice === now.device) {
        return;
      }
      const keepDraft = draft.value?.id === now.id && draftDevice === now.device && past.value.length > 0;
      draftDevice = now.device;
      await load(now.id, keepDraft);
    },
    { immediate: true },
  );

  return {
    saved,
    draft,
    status,
    dirty,
    canUndo,
    canRedo,
    listed,
    edit,
    undo,
    redo,
    discard,
    save,
    resolveConflict,
    activate: commander.activateProfile,
    create,
  };
});
