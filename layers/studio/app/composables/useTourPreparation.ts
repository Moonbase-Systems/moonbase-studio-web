import { onScopeDispose } from 'vue';

import { useTourStore } from '../../../tour/app/store/tour.store';
import type { StudioTourPreparation } from '../application/studio-tours';
import { useStudioSessionStore } from '../store/studio-session.store';

/**
 * Lets the component that holds a part of the view show it for a step of a tour. The Editor comes on
 * screen first. `show` may change only the view, and nothing when the part is already visible.
 */
export function useTourPreparation(name: StudioTourPreparation, show?: () => void): void {
  const tours = useTourStore();
  const store = useStudioSessionStore();

  onScopeDispose(
    tours.registerPreparation(name, () => {
      if (store.workspaceView !== 'editor') {
        store.setWorkspaceView('editor');
      }
      show?.();
    }),
  );
}
