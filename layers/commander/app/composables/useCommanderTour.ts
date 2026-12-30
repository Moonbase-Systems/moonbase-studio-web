import { computed, onScopeDispose } from 'vue';

import { useTourStore } from '../../../tour/app/store/tour.store';
import { steersStream } from '../application/commander-output-keys';
import { useCommanderStore } from '../store/commander.store';
import { useCommanderProfileStore } from '../store/commander-profile.store';

/** Tells the tours what they need to know about the Commander. Mount once, below `StudioWorkspace`. */
export function useCommanderTour(): void {
  const tours = useTourStore();
  const commander = useCommanderStore();
  const profiles = useCommanderProfileStore();
  const streamKey = computed(() => steersStream(profiles.steering, commander.device?.modules ?? []));

  const unregister = [
    // No step of the device teaches the output yet.
    tours.registerDevice(() => ({ touring: commander.device?.touring ?? false, rehearsal: false })),
    tours.registerRequirement('commander-stream-key', {
      isMet: () => streamKey.value,
      reasonKey: 'tour.requires.commander',
    }),
  ];
  onScopeDispose(() => unregister.forEach((remove) => remove()));
}
