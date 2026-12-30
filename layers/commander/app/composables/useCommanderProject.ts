import { onScopeDispose, watch } from 'vue';

import { useDemoProject } from '../../../studio/app/composables/useDemoProject';
import { useTourStore } from '../../../tour/app/store/tour.store';
import { createCommanderProject } from '../application/commander-project';
import { useCommanderStore } from '../store/commander.store';
import { useCommanderProfileStore } from '../store/commander-profile.store';

/** Answers the Commander when its demo session or tutorial wants a project of Studio. Mount once. */
export function useCommanderProject(): void {
  const { t } = useI18n();
  const commander = useCommanderStore();
  const profiles = useCommanderProfileStore();
  const tours = useTourStore();
  const { openDemoProject, closeDemoProject } = useDemoProject();
  const project = createCommanderProject({
    open: openDemoProject,
    close: closeDemoProject,
    onAir: () => tours.blocked,
    modules: () => commander.device?.modules ?? [],
    tell: commander.tellProject,
    lend: commander.lendProfile,
    parameterName: (parameter) => t(`commander.parameter.${parameter}`),
    onLent: (profile) => {
      profiles.lent = profile;
    },
  });

  const stopRequests = commander.onProjectRequest((request) => void project.handle(request));
  watch(
    () => commander.isConnected,
    (connected) => {
      if (!connected) {
        project.lost();
      }
    },
  );
  watch(
    () => tours.blocked,
    (onAir) => {
      if (onAir) {
        project.end();
      }
    },
  );
  onScopeDispose(() => {
    stopRequests();
    project.end();
  });
}
