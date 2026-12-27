import { effectScope, type Ref, shallowRef, watch } from 'vue';

import { type DirectorLog, EMPTY_DIRECTOR_LOG, nextDirectorLog } from '../application/director-log';
import { findPlugin } from '../application/director-plugins-view';
import { useStudioSessionStore } from '../store/studio-session.store';
import { useDirector } from './useDirector';

const log = shallowRef<DirectorLog>(EMPTY_DIRECTOR_LOG);
let started = false;

/**
 * The change log of the Studio desk (.ai/docs/architecture/virtual-studio.md). The first call, from a component
 * setup in the browser, starts one watcher that lives as long as the tab: it reads the director
 * like the desk (Bridge, or the preview of the demo page through `inject`) and keeps the last
 * changes after the desk unmounts. Nothing is stored; a reload empties the log. The demo page and
 * the real app in one tab share the log until a reload.
 */
export function useDirectorLog(): Readonly<Ref<DirectorLog>> {
  if (import.meta.client && !started) {
    started = true;
    effectScope(true).run(() => {
      const store = useStudioSessionStore();
      const { availability, state, plugins } = useDirector();
      watch(
        () => ({
          ready: availability.value === 'ready',
          decision: state.value?.decision ?? null,
          project: store.project ?? null,
          plugin: findPlugin(plugins.value, store.project?.settings.director?.plugin ?? null),
        }),
        ({ ready, decision, project, plugin }) => {
          const next = nextDirectorLog(log.value, { ready, projectId: project?.id ?? null, decision, project, plugin });
          if (next !== log.value) {
            log.value = next;
          }
        },
        { immediate: true },
      );
    });
  }
  return log;
}
