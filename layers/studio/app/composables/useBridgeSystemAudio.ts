import { computed } from 'vue';

import { systemAudioFromBridge } from '../application/bridge-system-audio';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';

/** Bridge captures this document's system audio, so the browser need not (`getDisplayMedia`). */
export function useBridgeSystemAudio() {
  const bridge = useBridgeConnectionStore();
  const store = useStudioSessionStore();
  return computed(() =>
    systemAudioFromBridge({
      playsSystemAudio: bridge.playsSystemAudio,
      mixesAudio: bridge.mixesAudio,
      loadedProjectId: bridge.loadedProjectId,
      projectId: store.project?.id ?? null,
    }),
  );
}
