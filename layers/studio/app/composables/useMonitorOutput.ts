import { onMounted, onScopeDispose, watch } from 'vue';

import { browserOutputFor } from '../application/audio-device-match';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import type { StudioAudioDeviceHandle } from './useStudioAudioDevices';
import type { StudioAudioEngineHandle } from './useStudioAudioEngine';

/**
 * Plays the browser monitor on the output with the same name as the Bridge output saved in the
 * document (the mirror until Bridge mixes in stage 9). Without a match it stays on the system output.
 */
export function useMonitorOutput(engine: StudioAudioEngineHandle, devices: StudioAudioDeviceHandle): void {
  const bridge = useBridgeConnectionStore();
  const store = useStudioSessionStore();
  let applied = '';

  let stop: (() => void) | null = null;

  // The engine starts on mount, so the watch does too.
  onMounted(() => {
    stop = watch(
      () =>
        browserOutputFor(
          store.project?.settings.audio.monitorDeviceId,
          bridge.isSessionUsable ? bridge.devices : [],
          devices.snapshot.outputs,
        ),
      async (sinkId) => {
        if (sinkId === applied) {
          return;
        }
        applied = sinkId;
        const result = await engine.setMonitorSink(sinkId);
        if (!result.ok) {
          applied = '';
        }
      },
      { immediate: true },
    );
  });
  onScopeDispose(() => stop?.());
}
