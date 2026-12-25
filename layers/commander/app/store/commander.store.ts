import { defineStore } from 'pinia';
import { computed, shallowRef } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import { createCommanderSession } from '../application/commander-session';
import type { CommanderConnectionState } from '../models/commander-connection.domain';
import type { CommanderControlEvent } from '../models/commander-device.domain';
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
    if (next.status === 'failed') {
      ownership?.release();
    }
  });
  let ownership: CommanderOwnership | null = null;
  /** Another tab holds the Commander: `busy` before this one asked for it, `taken` when it took it from here. */
  const otherTab = shallowRef<'busy' | 'taken' | null>(null);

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
    connect,
    disconnect,
    onControlEvent,
    readProfile: session.readProfile,
    writeProfile: session.writeProfile,
    activateProfile: session.activateProfile,
    deleteProfile: session.deleteProfile,
    identify: session.identify,
    tell: session.tell,
  };
});
