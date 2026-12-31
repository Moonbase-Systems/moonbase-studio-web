import { onScopeDispose } from 'vue';

import { type TourDemoProject, useTourStore } from '../../../tour/app/store/tour.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { useDemoProject } from './useDemoProject';

/** Gives the tours the demo project. The Commander opens it too: whoever was first has it (`useDemoProject`). */
export function useTourDemoProject(): void {
  const tours = useTourStore();
  const session = useStudioSessionStore();
  const { openDemoProject, closeDemoProject, demoHolder } = useDemoProject();

  const demo: TourDemoProject = {
    open: async () => (await openDemoProject({ kind: 'demo', hasFader: false, holder: 'tour' })) !== null,
    close: () => closeDemoProject('tour'),
    isOpen: () => session.lent && demoHolder.value === 'tour',
    isTaken: () => demoHolder.value === 'commander',
  };

  const unregister = tours.registerDemoProject(demo);
  onScopeDispose(() => {
    unregister();
    demo.close();
  });
}
