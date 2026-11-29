import { onBeforeUnmount, onMounted, watch } from 'vue';

import { createBridgeProjectSyncDriver } from '../infrastructure/bridge/bridge-project-sync-driver';
import type { Project } from '../models/project.domain';
import {
  CURRENT_PROJECT_FILE_FORMAT_VERSION,
  serializeProjectFile,
  toProjectFile,
} from '../serialization/project-file';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../store/bridge-project-sync.store';
import { useStudioSessionStore } from '../store/studio-session.store';

/**
 * Sends the open project to Bridge: `session.load` when Bridge has another document, then
 * `project.update` after every committed change. Client only. Mount next to `useBridgeConnection`.
 */
export function useBridgeProjectSync() {
  const bridge = useBridgeConnectionStore();
  const session = useStudioSessionStore();
  const sync = useBridgeProjectSyncStore();
  const stops: (() => void)[] = [];

  onMounted(() => {
    const driver = createBridgeProjectSyncDriver({
      send: (type, payload) => bridge.send(type, payload),
      document: () => (session.project ? toProjectFile(session.project) : null),
      onState: (state) => sync.set(state),
      log: (message, detail) => console.warn(`[bridge] ${message}`, detail ?? ''),
    });

    // Bridge side: the snapshot after a handshake, later session states, and the loss of the socket.
    let ready = false;
    stops.push(
      watch(
        () => bridge.state,
        (state) => {
          if (state.status !== 'connected') {
            if (ready) {
              ready = false;
              driver.dispatch({ kind: 'bridge_lost' });
            }
            return;
          }
          if (!state.session) {
            return;
          }
          if (!ready) {
            ready = true;
            driver.dispatch({
              kind: 'bridge_ready',
              session: state.session.state,
              revision: state.session.revision ?? null,
              formats: state.hello.capabilities.projectFormatVersions,
              formatVersion: CURRENT_PROJECT_FILE_FORMAT_VERSION,
              now: Date.now(),
            });
            return;
          }
          driver.dispatch({ kind: 'bridge_session', session: state.session.state });
        },
        { immediate: true },
      ),
    );

    // Studio side: open, close, and committed changes of the persistable document.
    let openId: string | null = null;
    let lastSent: string | null = null;
    const onProject = (project: Project | null, gesture: boolean) => {
      if (!project) {
        if (openId !== null) {
          openId = null;
          lastSent = null;
          driver.dispatch({ kind: 'project_closed' });
        }
        return;
      }
      if (gesture) {
        return;
      }
      const serialized = serializeProjectFile(project);
      if (project.id !== openId) {
        openId = project.id;
        lastSent = serialized;
        driver.dispatch({ kind: 'project_opened', now: Date.now() });
        return;
      }
      if (serialized !== lastSent) {
        lastSent = serialized;
        driver.dispatch({ kind: 'document_changed', now: Date.now() });
      }
    };
    stops.push(
      watch(
        () => [session.project, session.gestureActive] as const,
        ([project, gesture]) => onProject(project, gesture),
        { immediate: true },
      ),
    );
  });

  onBeforeUnmount(() => {
    for (const stop of stops.splice(0)) {
      stop();
    }
    sync.reset();
  });

  return sync;
}
