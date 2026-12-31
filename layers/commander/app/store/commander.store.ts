import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import { createCommanderSession } from '../application/commander-session';
import type { CommanderConnectionState } from '../models/commander-connection.domain';
import { type CommanderControlEvent, type CommanderResetScope, playsAlone } from '../models/commander-device.domain';
import type { CommanderShown } from '../models/commander-live.domain';
import type { CommanderOwnership } from '../ports/commander-ownership';
import type { CommanderTransport } from '../ports/commander-transport';

/**
 * The Commander this tab holds.
 *
 * Session state, kept apart from the project document (ADR-010). Nothing here is persisted
 * or written to `ProjectFile`.
 */
export const useCommanderStore = defineStore(STORE_KEYS.COMMANDER, () => {
  const session = createCommanderSession();
  const state = shallowRef<CommanderConnectionState>(session.getState());
  session.subscribe((next) => {
    state.value = next;
    if (next.status !== 'connected' || !playsAlone(next.device)) {
      demoShown.value = null;
    } else {
      demoShown.value ??= new Map();
    }
    if (next.status === 'failed') {
      ownership?.release();
    }
  });
  let ownership: CommanderOwnership | null = null;
  /** Another tab holds the Commander: `busy` before this one asked for it, `taken` when it took it from here. */
  const otherTab = shallowRef<'busy' | 'taken' | null>(null);

  /** What the controls show now, by `controlKey`. Written by the live link. */
  const shown = shallowRef<ReadonlyMap<string, CommanderShown>>(new Map());

  /** The same while the device plays a demo by itself. `null`: it does not. Nothing of it reaches the project. */
  const demoShown = shallowRef<ReadonlyMap<string, CommanderShown> | null>(null);
  session.subscribeDemo((changed) => {
    demoShown.value = new Map([...(demoShown.value ?? []), ...changed]);
  });

  /** The device waits on its screen for the code of its lock, before a command of this Studio. */
  const codeAsked = ref(false);
  const onAsked = (asked: boolean) => (codeAsked.value = asked);

  const status = computed(() => state.value.status);
  const isConnected = computed(() => state.value.status === 'connected');
  const device = computed(() => (state.value.status === 'connected' ? state.value.device : null));

  /** Connects through `transport`. With `take` a Commander held by another tab comes here. */
  async function connect(transport: CommanderTransport, owner: CommanderOwnership, options: { take?: boolean } = {}) {
    if (state.value.status === 'connecting' || state.value.status === 'connected') {
      return;
    }
    await session.disconnect();
    const mine = await owner.claim({
      take: options.take ?? false,
      onTaken: () => {
        otherTab.value = 'taken';
        void session.disconnect();
      },
    });
    otherTab.value = mine ? null : 'busy';
    if (!mine) {
      return;
    }
    ownership = owner;
    await session.connect(transport, { waitForPort: options.take });
  }

  async function disconnect() {
    await session.disconnect();
    ownership?.release();
  }

  /** Calls `listener` for everything a hand does on the device. Returns the way to stop. */
  function onControlEvent(listener: (event: CommanderControlEvent) => void): () => void {
    return session.subscribeEvents(listener);
  }

  return {
    state,
    status,
    isConnected,
    device,
    otherTab,
    shown,
    demoShown,
    connect,
    disconnect,
    onControlEvent,
    readProfile: session.readProfile,
    writeProfile: session.writeProfile,
    activateProfile: session.activateProfile,
    deleteProfile: session.deleteProfile,
    sendPicture: session.sendPicture,
    deletePicture: session.deletePicture,
    sendStill: session.sendStill,
    changeSettings: session.changeSettings,
    diagnose: session.diagnose,
    refreshVersions: session.refreshVersions,
    pair: session.pair,
    codeAsked,
    leaveCode: session.leaveCode,
    removePairing: (id: string) => session.removePairing(id, onAsked),
    unlock: session.unlock,
    startDemo: session.startDemo,
    stopDemo: session.stopDemo,
    stopTour: session.stopTour,
    startTour: session.startTour,
    goBack: () => session.goBack(onAsked),
    changeLock: session.changeLock,
    controlDemo: session.controlDemo,
    calibrateFaders: session.calibrateFaders,
    identify: session.identify,
    onProjectRequest: session.subscribeProjects,
    tellProject: session.tellProject,
    lendProfile: session.lendProfile,
    tell: session.tell,
    sendFirmware: session.sendFirmware,
    installFirmware: session.installFirmware,
    onUpdateStatus: session.subscribeUpdates,
    sendRelease: session.sendRelease,
    offerFirmware: session.offerFirmware,
    withdrawOffer: session.withdrawOffer,
    onOfferAnswer: session.subscribeAnswers,
    factoryReset: (scope: CommanderResetScope) => session.factoryReset(scope, onAsked),
  };
});
