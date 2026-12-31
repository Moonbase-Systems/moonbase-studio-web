import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import {
  compareVersions,
  inOrder,
  updateChoices,
  updateProgress,
  updateSeconds,
} from '../application/commander-update';
import { browserName } from '../infrastructure/browser-name';
import { type CommanderModule, isClosed } from '../models/commander-device.domain';
import type { CommanderRefusal } from '../models/commander-profile.domain';
import {
  type CommanderFirmware,
  type CommanderOffer,
  type CommanderRelease,
  type CommanderUpdateFile,
  type CommanderUpdateStatus,
  type CommanderUpdateStep,
  isOver,
} from '../models/commander-update.domain';
import { useCommanderStore } from './commander.store';

/** A device refuses an image in the first seconds after its start. */
const BUSY_RETRY_MS = 2000;
const BUSY_RETRIES = 7;
/** A module that restarts, or a device that is away, comes back sooner. */
const SILENCE_MS = 120_000;

/** One update of the set: from the chosen file to the last module. It outlives the link, because the device restarts. */
export const useCommanderUpdateStore = defineStore(STORE_KEYS.COMMANDER_UPDATE, () => {
  const commander = useCommanderStore();

  /** The view is open. It stays while the device is away. */
  const open = ref(false);
  /** The file is for a repair, so the device gets no offer of an update. */
  const quiet = ref(false);
  const firmwares = shallowRef<CommanderFirmware[]>([]);
  /** The list of changes of the chosen file. */
  const release = shallowRef<CommanderRelease | null>(null);
  const chosen = shallowRef<ReadonlySet<string>>(new Set());
  const phase = ref<'choosing' | 'sending' | 'installing' | 'over'>('choosing');
  const steps = shallowRef<CommanderUpdateStep[]>([]);
  const sent = ref(0);
  /** The image that is on its way, and how much of it has arrived. */
  const sending = shallowRef<{ type: CommanderFirmware['type']; share: number } | null>(null);
  /** The set as it was, for the picture while the device is away. */
  const modules = shallowRef<CommanderModule[]>([]);
  let watchdog: ReturnType<typeof setTimeout> | undefined;

  const running = computed(() => phase.value === 'sending' || phase.value === 'installing');
  /** The module at the other end of the cable. */
  const direct = computed(() => {
    const { state } = commander;
    return state.status === 'connected' ? state.device.uid : state.status === 'incompatible' ? state.uid : null;
  });

  const present = computed<CommanderModule[]>(() => {
    const { state } = commander;
    if (state.status === 'connected') {
      return state.device.modules;
    }
    if (state.status !== 'incompatible') {
      return [];
    }
    const { uid, type, firmware } = state;
    const nothing = { edge: null, position: 0, bay: null, fault: null, board: 0, keys: 0, encoders: 0, faders: 0 };
    return [{ uid, type, firmware, state: 'incompatible', ...nothing }];
  });
  watch(
    present,
    (now) => {
      if (now.length > 0 && !running.value) {
        modules.value = now;
      }
    },
    { immediate: true },
  );

  const choices = computed(() => updateChoices(modules.value, firmwares.value));
  const progress = computed(() => updateProgress(steps.value, firmwares.value, sent.value));
  /** The steps for the eye. The module on the cable writes its image while it comes, before its own step begins. */
  const shownSteps = computed(() =>
    steps.value.map((step) => {
      if (step.uid !== direct.value || step.state !== 'waiting') {
        return step;
      }
      if (phase.value === 'installing') {
        return { ...step, percent: 100 };
      }
      return sending.value?.type === step.type
        ? { ...step, state: 'writing' as const, percent: Math.floor(sending.value.share * 100) }
        : step;
    }),
  );
  const failed = computed(() => steps.value.filter((step) => isOver(step) && step.state !== 'done'));

  const patch = (which: (step: CommanderUpdateStep) => boolean, change: Partial<CommanderUpdateStep>) => {
    steps.value = steps.value.map((step) => (which(step) ? { ...step, ...change } : step));
  };
  const fail = (which: (step: CommanderUpdateStep) => boolean, reason: CommanderRefusal) =>
    patch((step) => !isOver(step) && which(step), { state: 'failed', reason });

  /** The end, and the watch over a device that does not come back. A module that waits for the end of a stream may wait long. */
  function settle() {
    clearTimeout(watchdog);
    if (phase.value !== 'installing') {
      return;
    }
    if (steps.value.every(isOver)) {
      phase.value = 'over';
    } else if (!direct.value || steps.value.some(({ state }) => state === 'restarting')) {
      watchdog = setTimeout(() => {
        fail(() => true, 'no-connection');
        settle();
      }, SILENCE_MS);
    }
  }

  function onStatus({ uid, state, percent, version }: CommanderUpdateStatus) {
    const known = steps.value.some((step) => step.uid === uid);
    if (phase.value === 'installing' && known) {
      patch((step) => step.uid === uid, { state, percent });
    } else if (!isOver({ state }) && phase.value !== 'sending') {
      // Started by another tab or by the phone, or before this page was loaded.
      const module = modules.value.find((item) => item.uid === uid);
      const step = { uid, state, percent, to: version, reason: null };
      const about = {
        type: module?.type ?? 'unknown',
        inBay: module?.bay != null,
        from: module?.firmware ?? '',
      } as const;
      steps.value = [...(phase.value === 'installing' ? steps.value : []), { ...step, ...about }];
      phase.value = 'installing';
      open.value = true;
    }
    settle();
  }
  commander.onUpdateStatus(onStatus);
  watch(direct, settle);

  function show() {
    open.value = true;
    if (phase.value === 'over') {
      reset();
    }
  }

  function reset() {
    phase.value = 'choosing';
    steps.value = [];
    sent.value = 0;
    modules.value = present.value.length > 0 ? present.value : modules.value;
  }

  /** Takes the images of a file. Everything that has an older firmware is chosen. */
  function choose(file: CommanderUpdateFile) {
    firmwares.value = file.firmwares;
    release.value = file.release;
    chosen.value = new Set(choices.value.filter(({ relation }) => relation === 'newer').map(({ uid }) => uid));
  }

  function toggle(uid: string) {
    const next = new Set(chosen.value);
    if (!next.delete(uid)) {
      next.add(uid);
    }
    chosen.value = next;
  }

  async function send(firmware: CommanderFirmware, before: number) {
    for (let left = BUSY_RETRIES; ; left -= 1) {
      const result = await commander.sendFirmware(firmware, (done) => {
        sent.value = before + done;
        sending.value = { type: firmware.type, share: done / firmware.content.length };
      });
      if (result.ok || result.reason !== 'busy' || left === 0) {
        return result;
      }
      await new Promise((resolve) => setTimeout(resolve, BUSY_RETRY_MS));
    }
  }

  async function start() {
    if (running.value || !direct.value) {
      return;
    }
    const wanted = planned.value;
    if (wanted.length === 0) {
      return;
    }
    steps.value = inOrder(wanted, direct.value).map(({ uid, type, inBay, from, to }) => ({
      uid,
      type,
      inBay,
      from,
      to: to ?? '',
      state: 'waiting',
      percent: 0,
      reason: null,
    }));
    sent.value = 0;
    phase.value = 'sending';

    let before = 0;
    for (const firmware of firmwares.value.filter(({ type }) => wanted.some((item) => item.type === type))) {
      const result = await send(firmware, before);
      before += firmware.content.length;
      sent.value = before;
      if (!result.ok) {
        fail(({ type }) => type === firmware.type, result.reason);
      }
    }
    sending.value = null;
    phase.value = 'installing';
    for (const step of steps.value.filter((item) => !isOver(item))) {
      const firmware = firmwares.value.find(({ type }) => type === step.type);
      const result = firmware ? await commander.installFirmware(step.uid, firmware) : null;
      if (result && !result.ok) {
        fail(({ uid }) => uid === step.uid, result.reason);
      }
    }
    settle();
  }

  const planned = computed(() => choices.value.filter(({ uid, to }) => to !== null && chosen.value.has(uid)));
  const seconds = computed(() => updateSeconds(planned.value, firmwares.value));

  /** The update as `core` can show it. A closed device takes no offer, and no device takes one older than its program. */
  const offer = computed<CommanderOffer | null>(() => {
    const { device } = commander;
    const core = device?.modules.find(({ uid, type }) => uid === device.uid && type === 'core');
    const version = release.value?.version ?? firmwares.value.find(({ type }) => type === 'core')?.version;
    if (
      quiet.value ||
      !device ||
      !core ||
      !version ||
      phase.value !== 'choosing' ||
      device.shopMode ||
      isClosed(device)
    ) {
      return null;
    }
    const news = planned.value.some(({ relation }) => relation === 'newer');
    return news && compareVersions(version, core.firmware) >= 0
      ? { version, seconds: seconds.value, modules: planned.value.length, host: browserName() }
      : null;
  });
  const offerKey = computed(() => JSON.stringify(offer.value));

  /** What the screen of the device says about this update. `null`: nothing. */
  const offered = ref<'shown' | 'later' | null>(null);
  /** What the device has now, so nothing goes twice. The end of the link takes both off it. */
  let told: { key: string; version: string } | null = null;
  let toldRelease: CommanderRelease | null = null;

  async function tellOffer() {
    const next = offer.value;
    const key = offerKey.value;
    // A new offer would take back the yes that has started this update.
    if (running.value || !commander.isConnected || key === told?.key) {
      return;
    }
    if (!next) {
      if (told) {
        told = null;
        toldRelease = null;
        offered.value = null;
        await commander.withdrawOffer();
      }
      return;
    }
    const list = release.value;
    if (list && list !== toldRelease) {
      if (!(await commander.sendRelease(list)).ok) {
        return;
      }
      toldRelease = list;
    }
    // Changed or started meanwhile: the next turn tells it.
    if (key !== offerKey.value) {
      return;
    }
    // Before the answer of the device: the person can be as fast.
    told = { key, version: next.version };
    offered.value = 'shown';
    if (!(await commander.offerFirmware(next)).ok) {
      // A firmware from before the offers. The update starts here then.
      offered.value = null;
    }
  }

  let telling: Promise<unknown> = Promise.resolve();
  watch([offerKey, running], () => {
    telling = telling.then(tellOffer);
  });
  watch(
    () => commander.isConnected,
    () => {
      told = null;
      toldRelease = null;
      offered.value = null;
    },
    { flush: 'sync' },
  );

  commander.onOfferAnswer(({ version, accepted }) => {
    if (version !== told?.version || phase.value !== 'choosing') {
      return;
    }
    if (accepted) {
      open.value = true;
      void start();
    } else {
      offered.value = 'later';
    }
  });

  /** Once more, only the modules that have not got it. */
  function retry() {
    chosen.value = new Set(failed.value.map(({ uid }) => uid));
    reset();
    return start();
  }

  return {
    open,
    quiet,
    firmwares,
    release,
    seconds,
    offered,
    chosen,
    phase,
    steps,
    shownSteps,
    modules,
    running,
    direct,
    choices,
    progress,
    failed,
    show,
    reset,
    choose,
    toggle,
    start,
    retry,
  };
});
