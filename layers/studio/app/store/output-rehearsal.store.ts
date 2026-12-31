import { defineStore } from 'pinia';
import { computed, shallowRef, watch } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import { useTourStore } from '../../../tour/app/store/tour.store';
import { NO_REHEARSAL, type OutputRehearsalCommand, rehearse } from '../application/output-rehearsal';
import { useStudioSessionStore } from './studio-session.store';

/**
 * The stream and the recording a tour lets the user try. `useBridgeStream` and `useBridgeRecording` ask it first, so
 * the buttons of Studio and the keys of the Commander do the same. It ends with the tour, however that ends.
 */
export const useOutputRehearsalStore = defineStore(STORE_KEYS.OUTPUT_REHEARSAL, () => {
  const tours = useTourStore();
  const session = useStudioSessionStore();
  const state = shallowRef(NO_REHEARSAL);

  watch(
    () => tours.rehearsal,
    () => {
      state.value = NO_REHEARSAL;
    },
    { flush: 'sync' },
  );

  function run(command: OutputRehearsalCommand): void {
    if (tours.rehearsal) {
      state.value = rehearse(state.value, command, Date.now());
    }
  }

  return {
    state,
    /** Start and stop are a rehearsal now. */
    active: computed(() => tours.rehearsal),
    /** No real output starts from this tab now: a tour runs, or a lent project is open. A real one can still be stopped. */
    held: computed(() => tours.outputHeld || (session.lent && !tours.blocked)),
    streaming: computed(() => state.value.streamSince !== null),
    recording: computed(() => state.value.recordingSince !== null),
    streamEnded: computed(() => state.value.streamEnded),
    run,
  };
});
