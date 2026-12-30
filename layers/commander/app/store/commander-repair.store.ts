import { until } from '@vueuse/core';
import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import type { CommanderRefusal } from '../models/commander-profile.domain';
import { useCommanderStore } from './commander.store';
import { useCommanderAccessStore } from './commander-access.store';
import { useCommanderUpdateStore } from './commander-update.store';

/** The device is away for a few seconds after its new program has started. */
const RETURN_MS = 60_000;
const BUSY_RETRY_MS = 2000;
const BUSY_RETRIES = 7;

/**
 * The repair: the program of `core` once more, then the factory state. The program goes first, so a file that does not
 * fit costs nobody their settings.
 */
export const useCommanderRepairStore = defineStore(STORE_KEYS.COMMANDER_REPAIR, () => {
  const commander = useCommanderStore();
  const access = useCommanderAccessStore();
  const update = useCommanderUpdateStore();

  /** The view is open. It stays while the device restarts. */
  const open = ref(false);
  watch(open, (now) => (update.quiet = now), { flush: 'sync' });
  const phase = ref<'ready' | 'program' | 'reset' | 'done' | 'failed'>('ready');
  /** What stopped it. Until the reset nothing of the settings is gone. */
  const failure = shallowRef<{ at: 'program' | 'reset'; reason: CommanderRefusal } | null>(null);

  const running = computed(() => phase.value === 'program' || phase.value === 'reset');
  const core = computed(
    () => commander.device?.modules.find(({ uid, type }) => type === 'core' && uid === commander.device?.uid) ?? null,
  );
  /** The program from the chosen file. */
  const program = computed(() => update.firmwares.find(({ type }) => type === 'core') ?? null);
  const canStart = computed(
    () => core.value !== null && program.value !== null && !access.closed && !running.value && !update.running,
  );

  function fail(at: 'program' | 'reset', reason: CommanderRefusal) {
    failure.value = { at, reason };
    phase.value = 'failed';
  }

  async function wipe(): Promise<CommanderRefusal | null> {
    for (let left = BUSY_RETRIES; ; left -= 1) {
      const refused = await access.reset({ settings: true, profiles: true, pairings: true });
      if (refused !== 'busy' || left === 0) {
        return refused;
      }
      await new Promise((resolve) => setTimeout(resolve, BUSY_RETRY_MS));
    }
  }

  async function start() {
    const target = core.value;
    if (!canStart.value || !target) {
      return;
    }
    failure.value = null;
    phase.value = 'program';
    update.reset();
    update.chosen = new Set([target.uid]);
    await update.start();
    await until(() => update.running).toBe(false);
    const [step] = update.steps;
    if (step?.state !== 'done') {
      fail('program', step?.reason ?? 'failed');
      return;
    }
    phase.value = 'reset';
    await until(() => commander.device?.uid === target.uid).toBe(true, { timeout: RETURN_MS });
    // Another set on the cable must keep its settings.
    const refused = commander.device?.uid === target.uid ? await wipe() : 'no-connection';
    if (refused) {
      fail('reset', refused);
    } else {
      phase.value = 'done';
    }
  }

  function show() {
    if (!running.value) {
      phase.value = 'ready';
      failure.value = null;
    }
    open.value = true;
  }

  return { open, phase, failure, running, core, program, canStart, start, show };
});
