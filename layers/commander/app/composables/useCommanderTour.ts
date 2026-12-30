import { computed, onScopeDispose, watch } from 'vue';

import { useTourStore } from '../../../tour/app/store/tour.store';
import { steersStream } from '../application/commander-output-keys';
import { COMMANDER_TOUR_STEPS, createCommanderTour } from '../application/commander-tour';
import { useCommanderStore } from '../store/commander.store';
import { useCommanderProfileStore } from '../store/commander-profile.store';

/**
 * Tells the tours what they need to know about the Commander, and shows the steps of its own tutorial. Mount once,
 * below `StudioWorkspace`.
 */
export function useCommanderTour(): void {
  const { t } = useI18n();
  const tours = useTourStore();
  const commander = useCommanderStore();
  const profiles = useCommanderProfileStore();
  const streamKey = computed(() => steersStream(profiles.steering, commander.device?.modules ?? []));
  const running = computed(() => commander.device?.tour ?? null);

  const tour = createCommanderTour({
    show: tours.show,
    stop: tours.stop,
    label: () => t('commander.tour.label'),
    stopOnDevice: () => void commander.stopTour(),
  });

  const unregister = [
    ...COMMANDER_TOUR_STEPS.map(tours.registerExternalStep),
    tours.registerDevice(() => ({
      touring: running.value !== null,
      rehearsal: running.value?.topic === 'live-output',
    })),
    tours.registerExternalEnd(tour.ended),
    tours.registerRequirement('commander-stream-key', {
      isMet: () => streamKey.value,
      reasonKey: 'tour.requires.commander',
    }),
  ];
  watch(running, tour.follow, { immediate: true });
  onScopeDispose(() => {
    tour.follow(null);
    unregister.forEach((remove) => remove());
  });
}
