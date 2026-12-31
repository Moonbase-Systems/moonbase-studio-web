import { computed } from 'vue';

import { useTourStore } from '../../../tour/app/store/tour.store';

/**
 * The colour over the page behind a dialog. A tour dims the page by itself, so a dialog that opens during one adds
 * nothing: twice dimmed, the page would be almost gone.
 */
export function useDialogCover() {
  const tours = useTourStore();
  return computed(() => (tours.mode === 'none' ? 'bg-surface/70' : null));
}
