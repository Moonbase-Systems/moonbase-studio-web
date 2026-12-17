import { shallowRef, watch } from 'vue';

import { cameraMatchKey, camerasToMatch, planCameraMatches } from '../application/camera-device-match';
import { listBrowserCameras } from '../infrastructure/camera/browser-cameras';
import type { SourceId } from '../models/ids.domain';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';

/** Camera sources whose name match after connecting found no single Bridge camera. */
export const cameraMatchIssues = shallowRef<ReadonlyMap<SourceId, 'none' | 'ambiguous'>>(new Map());

/**
 * Swaps cameras picked without Bridge for Bridge's camera with the same name (D8), once per source
 * and browser id. Undoing the swap does not trigger it again. Sources without a single match are
 * tried again when Bridge's camera list changes.
 */
export function useCameraDeviceMatching(): void {
  const bridge = useBridgeConnectionStore();
  const store = useStudioSessionStore();
  const tried = new Set<string>();
  let generation = 0;

  const usable = (): boolean => bridge.isSessionUsable && bridge.canCaptureCameras;
  const bridgeCameraIds = (): string[] =>
    bridge.devices.filter((device) => device.kind === 'camera').map((device) => device.id);

  watch(
    () => {
      if (!usable()) {
        return 'off';
      }
      const pending = camerasToMatch(store.project?.sources ?? [], bridge.devices, tried)
        .map((source) => `${source.id}:${source.deviceId}`)
        .join('|');
      return `${bridgeCameraIds().join('|')}#${pending}`;
    },
    async () => {
      const token = ++generation;
      if (!usable()) {
        cameraMatchIssues.value = new Map();
        return;
      }
      // Before the first list after the handshake no camera is known: not a reason to give up.
      if (bridgeCameraIds().length === 0) {
        return;
      }
      if (camerasToMatch(store.project?.sources ?? [], bridge.devices, tried).length === 0) {
        cameraMatchIssues.value = new Map();
        return;
      }
      const browserCameras = await listBrowserCameras();
      if (token !== generation || !usable()) {
        return;
      }
      const sources = store.project?.sources ?? [];
      const plan = planCameraMatches({ sources, devices: bridge.devices, browserCameras, tried });
      const replacements = plan.replacements.filter((replacement) =>
        sources.some(
          (source) =>
            source.id === replacement.sourceId &&
            source.type === 'camera' &&
            source.deviceId === replacement.fromDeviceId,
        ),
      );
      for (const replacement of replacements) {
        tried.add(cameraMatchKey(replacement.sourceId, replacement.fromDeviceId));
      }
      if (replacements.length > 0) {
        store.replaceCameraDevices(
          replacements.map(({ sourceId, deviceId, name }) => ({ sourceId, deviceId, ...(name ? { name } : {}) })),
        );
      }
      cameraMatchIssues.value = plan.unresolved;
    },
    { immediate: true },
  );
}
