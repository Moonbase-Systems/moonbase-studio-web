import { defineStore } from 'pinia';
import { computed, shallowRef, watch } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import type { CommanderProfile, CommanderRefusal } from '../models/commander-profile.domain';
import { useCommanderStore } from './commander.store';

/** Changes go to the device this long after the last one, so typing a label is one write. */
export const SAVE_AFTER_MS = 700;

export type ProfileStatus =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'saved' }
  | { kind: 'saving' }
  /** The profile changed on the device, and here too. The person chooses. */
  | { kind: 'conflict' }
  | { kind: 'failed'; reason: CommanderRefusal };

/**
 * The active profile of the device, open for editing. Studio steers by it at once,
 * and the device gets it after a moment.
 */
export const useCommanderProfileStore = defineStore(STORE_KEYS.COMMANDER_PROFILE, () => {
  const commander = useCommanderStore();
  const profile = shallowRef<CommanderProfile | null>(null);
  const status = shallowRef<ProfileStatus>({ kind: 'none' });
  /** Changed here and not on the device yet. */
  const dirty = shallowRef(false);
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** The running write. A second one waits for it. */
  let writing: Promise<void> | null = null;

  /** The active profile as the device lists it. */
  const listed = computed(() => {
    const { device } = commander;
    return device?.profiles.find(({ id }) => id === device.activeProfileId) ?? null;
  });

  const stopTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  async function load(id: number) {
    stopTimer();
    dirty.value = false;
    status.value = { kind: 'loading' };
    const result = await commander.readProfile(id);
    if (listed.value?.id !== id) {
      return;
    }
    if (result.ok) {
      profile.value = result.value;
      status.value = { kind: 'saved' };
    } else {
      status.value = { kind: 'failed', reason: result.reason };
    }
  }

  async function write(): Promise<void> {
    const sent = profile.value;
    if (!sent) {
      return;
    }
    dirty.value = false;
    status.value = { kind: 'saving' };
    const result = await commander.writeProfile(sent);
    if (profile.value?.id !== sent.id) {
      return;
    }
    if (!result.ok) {
      dirty.value = true;
      status.value = result.reason === 'conflict' ? { kind: 'conflict' } : { kind: 'failed', reason: result.reason };
      return;
    }
    profile.value = { ...profile.value, revision: result.value };
    status.value = dirty.value ? { kind: 'saving' } : { kind: 'saved' };
  }

  /** Sends the changes now. */
  async function save(): Promise<void> {
    stopTimer();
    await writing;
    if (!dirty.value) {
      return;
    }
    writing = write().finally(() => {
      writing = null;
    });
    await writing;
  }

  const saveLater = () => {
    stopTimer();
    timer = setTimeout(() => void save(), SAVE_AFTER_MS);
  };

  function edit(change: (before: CommanderProfile) => CommanderProfile) {
    const before = profile.value;
    const next = before && change(before);
    if (!next || next === before) {
      return;
    }
    profile.value = next;
    dirty.value = true;
    if (status.value.kind !== 'conflict') {
      status.value = { kind: 'saving' };
      saveLater();
    }
  }

  /** `here`: this version goes over the one on the device. `device`: the changes made here are lost. */
  async function resolveConflict(keep: 'here' | 'device') {
    const onDevice = listed.value;
    if (!onDevice || !profile.value) {
      return;
    }
    if (keep === 'device') {
      await load(onDevice.id);
      return;
    }
    profile.value = { ...profile.value, revision: onDevice.revision };
    dirty.value = true;
    await save();
  }

  /** Another profile becomes the active one. The changes of this one go to the device first. */
  async function activate(id: number) {
    await save();
    return commander.activateProfile(id);
  }

  /** Writes a new profile and makes it the active one. */
  async function create(next: CommanderProfile) {
    await save();
    const result = await commander.writeProfile({ ...next, revision: 0 });
    return result.ok ? commander.activateProfile(next.id) : result;
  }

  watch(
    listed,
    async (now) => {
      if (!now) {
        stopTimer();
        profile.value = null;
        dirty.value = false;
        status.value = { kind: 'none' };
        return;
      }
      // The list can come before the answer to the write that changed it.
      await writing;
      if (listed.value?.id !== now.id || listed.value.revision !== now.revision) {
        return;
      }
      const mine = profile.value;
      if (mine?.id === now.id && mine.revision === now.revision) {
        return;
      }
      if (mine?.id === now.id && dirty.value) {
        stopTimer();
        status.value = { kind: 'conflict' };
        return;
      }
      await load(now.id);
    },
    { immediate: true },
  );

  return { profile, status, dirty, listed, edit, save, resolveConflict, activate, create };
});
