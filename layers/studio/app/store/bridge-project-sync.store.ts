import { defineStore } from 'pinia';
import { computed, shallowRef } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import {
  type BridgeProjectSyncState,
  createBridgeProjectSyncState,
  foreignProgram,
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

  /** Bridge is on air with another project. This tab does not send its own until the stream stops. */
  const foreign = computed(() => foreignProgram(state.value));

  /** Revision restored with the working copy, handed to the sync when that project opens. */
  let restored: { projectId: string; revision: number } | null = null;

  function offerRestoredRevision(projectId: string, revision: number) {
    restored = { projectId, revision };
  }

  /** The restored revision for `projectId`, once. Any other project gets `null`. */
  function takeRestoredRevision(projectId: string): number | null {
    const offer = restored;
    restored = null;
    return offer?.projectId === projectId ? offer.revision : null;
  }

  function set(next: BridgeProjectSyncState) {
    state.value = next;
  }

  function reset() {
    state.value = createBridgeProjectSyncState();
  }

  return {
    state,
    inSync,
    refusal,
    bridgeRevision,
    foreign,
    offerRestoredRevision,
    takeRestoredRevision,
    set,
    reset,
  };
});
