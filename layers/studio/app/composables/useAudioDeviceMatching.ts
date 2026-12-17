import { shallowRef, watch } from 'vue';

import { audioMatchKey, microphonesToMatch, planAudioMatches } from '../application/audio-device-match';
import type { SourceId } from '../models/ids.domain';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import type { StudioAudioDeviceHandle } from './useStudioAudioDevices';

/** Microphone sources whose name match after connecting found no single Bridge input. */
export const audioMatchIssues = shallowRef<ReadonlyMap<SourceId, 'none' | 'ambiguous'>>(new Map());

/**
 * Swaps microphones picked without Bridge for Bridge's input with the same name (D8), once per
 * source and browser id. Undoing the swap does not trigger it again. Sources without a single match
 * are tried again when Bridge's or the browser's list changes.
 *
 * Takes the handle as an argument: the workspace provides it, so it cannot inject it itself.
 */
export function useAudioDeviceMatching(devices: StudioAudioDeviceHandle): void {
  const bridge = useBridgeConnectionStore();
  const store = useStudioSessionStore();
  const tried = new Set<string>();

  watch(
    () => {
      if (!bridge.listsAudioInputs) {
        return 'off';
      }
      const inputIds = bridge.bridgeAudioInputs.map((device) => device.id).join('|');
      const labels = devices.snapshot.inputs.map((device) => `${device.deviceId}=${device.label}`).join('|');
      const pending = microphonesToMatch(store.project?.sources ?? [], bridge.devices, tried)
        .map((source) => `${source.id}:${source.deviceId}`)
        .join('|');
      return `${inputIds}#${labels}#${pending}`;
    },
    () => {
      if (!bridge.listsAudioInputs) {
        audioMatchIssues.value = new Map();
        return;
      }
      const plan = planAudioMatches({
        sources: store.project?.sources ?? [],
        devices: bridge.devices,
        browserInputs: devices.snapshot.inputs,
        tried,
      });
      for (const replacement of plan.replacements) {
        tried.add(audioMatchKey(replacement.sourceId, replacement.fromDeviceId));
      }
      if (plan.replacements.length > 0) {
        store.replaceAudioDevices(plan.replacements.map(({ sourceId, deviceId }) => ({ sourceId, deviceId })));
      }
      audioMatchIssues.value = plan.unresolved;
    },
    { immediate: true },
  );
}
