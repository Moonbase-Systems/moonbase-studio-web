import { computed, onScopeDispose } from 'vue';

import { useTourStore } from '../../../tour/app/store/tour.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { BASICS_TOUR } from '../tours/basics.tour';

/** The proposal of the first tour, for the one place that shows it: until it is answered, the automatic setup waits. */
export function useTourProposal() {
  const tours = useTourStore();
  const store = useStudioSessionStore();
  onScopeDispose(tours.registerOffer(BASICS_TOUR.id));

  /** Not in the project of a demo: it is not the user's, and it is gone afterwards. */
  return computed(() => (store.project && !store.lent ? tours.proposal : null));
}
