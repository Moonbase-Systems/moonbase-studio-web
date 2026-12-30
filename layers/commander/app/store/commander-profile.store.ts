import { defineStore } from 'pinia';
import { computed, shallowRef, watch } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import { pictureIds, withDeviceNames } from '../application/commander-profile-edits';
import type { CommanderPicture } from '../models/commander-picture.domain';
import type { CommanderProfile, CommanderRefusal, CommanderResult } from '../models/commander-profile.domain';
import { useCommanderStore } from './commander.store';
import { useCommanderPicturesStore } from './commander-pictures.store';

/** Steps the person can take back before the save. */
const UNDO_STEPS = 50;

export type ProfileStatus =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'ready' }
  /** `progress` of the pictures, 0 to 1. `null` while the profile itself is written. */
  | { kind: 'saving'; progress: number | null }
  /** The profile changed on the device while it was edited here. The person chooses. */
  | { kind: 'conflict' }
  | { kind: 'failed'; reason: CommanderRefusal };

/**
 * The active profile of the device, and the draft the person edits. The controls work by the saved
 * profile until the draft is saved, so a mistake in the editor cannot change a key on air.
 */
export const useCommanderProfileStore = defineStore(STORE_KEYS.COMMANDER_PROFILE, () => {
  const commander = useCommanderStore();
  const pictures = useCommanderPicturesStore();
  /** As the device has it. */
  const saved = shallowRef<CommanderProfile | null>(null);
  /** Lent to the device with a project of Studio, for as long as that is open. Never saved or edited. */
  const lent = shallowRef<CommanderProfile | null>(null);
  /** Studio steers by this one. */
  const steering = computed(() => lent.value ?? saved.value);
  /** What the picture of the set shows: what the controls do now, or the draft. */
  const drawn = computed(() => lent.value ?? draft.value);
  const draft = shallowRef<CommanderProfile | null>(null);
  const status = shallowRef<ProfileStatus>({ kind: 'none' });
  const past = shallowRef<CommanderProfile[]>([]);
  const future = shallowRef<CommanderProfile[]>([]);
  /** The device the draft belongs to: it outlives a lost cable. */
  let draftDevice: string | null = null;
  /** What was open before another profile took its place for a while, with its undo. */
  let aside: {
    device: string;
    saved: CommanderProfile | null;
    profile: CommanderProfile;
    past: CommanderProfile[];
    future: CommanderProfile[];
  } | null = null;
  /** The running write. The list of profiles can come before its answer. */
  let writing: Promise<unknown> | null = null;

  const dirty = computed(() => draft.value !== saved.value && draft.value !== null);
  /** While a lent profile covers the draft, nothing changes in it unseen. */
  const canUndo = computed(() => !lent.value && past.value.length > 0);
  const canRedo = computed(() => !lent.value && future.value.length > 0);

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
    const before = lent.value ? null : draft.value;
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
    if (canUndo.value && before && draft.value) {
      future.value = [draft.value, ...future.value];
      past.value = past.value.slice(0, -1);
      draft.value = before;
    }
  }

  function redo() {
    const [next, ...rest] = future.value;
    if (canRedo.value && next && draft.value) {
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

  /** Keeps the draft and its undo until the same profile is active again. Without unsaved changes there is nothing to keep. */
  function setAside() {
    const profile = draft.value;
    aside =
      profile && draftDevice && dirty.value
        ? { device: draftDevice, saved: saved.value, profile, past: past.value, future: future.value }
        : null;
  }

  function dropAside() {
    aside = null;
  }

  /** The pictures go first, so a key never points at one that is not there. */
  async function sendPictures(profile: CommanderProfile): Promise<CommanderResult> {
    const there = new Set(commander.device?.storage?.files.map(({ id }) => id));
    const found = await Promise.all(pictureIds(profile).map((id) => (there.has(id) ? null : pictures.find(id))));
    const missing = found.filter((picture) => picture !== null);
    const total = missing.reduce((sum, { length }) => sum + length, 0);
    let sent = 0;
    for (const picture of missing) {
      const before = sent;
      const result = await commander.sendPicture(picture, (done) => {
        status.value = { kind: 'saving', progress: (before + done) / total };
      });
      if (!result.ok) {
        return result;
      }
      sent += picture.length;
    }
    status.value = { kind: 'saving', progress: null };
    return { ok: true, value: undefined };
  }

  /** Writes the draft to the device. From then on the controls work by it. */
  async function save(): Promise<CommanderResult> {
    const sent = draft.value && withDeviceNames(draft.value);
    if (!sent || status.value.kind === 'saving') {
      return { ok: false, reason: 'failed' };
    }
    if (!dirty.value) {
      return { ok: true, value: undefined };
    }
    draft.value = sent;
    status.value = { kind: 'saving', progress: null };
    const pictured = await sendPictures(sent);
    if (!pictured.ok) {
      status.value = { kind: 'failed', reason: pictured.reason };
      return pictured;
    }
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

  /** Pictures on the device that no profile shows. `null` when a profile could not be read. */
  async function unusedPictures(): Promise<string[] | null> {
    const used = new Set(draft.value ? pictureIds(draft.value) : []);
    for (const { id } of commander.device?.profiles ?? []) {
      const result = await commander.readProfile(id);
      if (!result.ok) {
        return null;
      }
      pictureIds(result.value).forEach((picture) => used.add(picture));
    }
    return (commander.device?.storage?.files ?? []).map(({ id }) => id).filter((id) => !used.has(id));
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
    const before = status.value;
    if (before.kind === 'saving') {
      return { ok: false, reason: 'failed' };
    }
    status.value = { kind: 'saving', progress: null };
    let result = await sendPictures(next);
    if (result.ok) {
      const written = await commander.writeProfile({ ...next, revision: 0 });
      result = written.ok ? await commander.activateProfile(next.id) : written;
    }
    // The new profile is read as soon as the device lists it, and that sets the status anew.
    if (status.value.kind === 'saving') {
      status.value = before;
    }
    return result;
  }

  /** The pictures of a profile that this browser still has. */
  async function picturesOf(profile: CommanderProfile): Promise<CommanderPicture[]> {
    const found = await Promise.all(pictureIds(profile).map((id) => pictures.find(id)));
    return found.filter((picture) => picture !== null);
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
      if (aside && aside.device === now.device && aside.profile.id === now.id) {
        const before = aside;
        aside = null;
        draft.value = before.profile;
        past.value = before.past;
        future.value = before.future;
        draftDevice = now.device;
        await load(now.id, true);
        // The device has sent it anew, and a step back to it has to count as saved.
        const same = saved.value;
        if (same && same.revision === before.saved?.revision) {
          const fresh = (step: CommanderProfile) => (step === before.saved ? same : step);
          past.value = past.value.map(fresh);
          future.value = future.value.map(fresh);
        }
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
    lent,
    steering,
    drawn,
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
    setAside,
    dropAside,
    save,
    resolveConflict,
    unusedPictures,
    picturesOf,
    activate: commander.activateProfile,
    create,
  };
});
