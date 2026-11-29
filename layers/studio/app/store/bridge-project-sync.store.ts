import { defineStore } from 'pinia';
import { computed, shallowRef } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import {
  type BridgeProjectSyncState,
  createBridgeProjectSyncState,
  isProjectInSync,
} from '../application/bridge-project-sync';

/**
 * Whether Bridge executes the document open in this tab.
 *
 * Session state (ADR-010). `useBridgeProjectSync` writes it. Nothing here enters `ProjectFile`.
 */
export const useBridgeProjectSyncStore = defineStore(STORE_KEYS.BRIDGE_PROJECT_SYNC, () => {
  const state = shallowRef<BridgeProjectSyncState>(createBridgeProjectSyncState());

  const inSync = computed(() => isProjectInSync(state.value));
  const refusal = computed(() => state.value.refused);
  /** Revision Bridge confirmed for this tab's document. */
  const bridgeRevision = computed(() => state.value.bridge);

  function set(next: BridgeProjectSyncState) {
    state.value = next;
  }

  function reset() {
    state.value = createBridgeProjectSyncState();
  }

  return { state, inSync, refusal, bridgeRevision, set, reset };
});
