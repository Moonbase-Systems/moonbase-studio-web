import { onScopeDispose, watch } from 'vue';

import { isBridgeCameraId } from '../application/camera-device-match';
import {
  cameraPreviewDeviceId,
  heldCameraPreviewSourceIds,
  holdCameraPreviewStream,
  peekCameraPreviewStream,
  releaseCameraPreviewStream,
  releaseCameraPreviewStreams,
} from '../components/properties-inspector/camera-preview-stream';
import { requestedCaptureFrameRate } from '../models/capture-rate.domain';
import { sourceCaptureFrameRate } from '../models/project-frame-rates';
import type { CameraSource } from '../models/source.domain';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';

/**
 * Opens each camera on the active scene once. Recording reuses the same stream.
 *
 * While Bridge captures cameras and serves previews, the browser opens none and closes the ones it
 * holds: a camera cannot be opened twice, and the editor shows Bridge's preview instead.
 */
export function useCameraPreview(onChange: () => void): void {
  const store = useStudioSessionStore();
  const bridge = useBridgeConnectionStore();
  let generation = 0;

  const bridgeShowsCameras = (): boolean =>
    bridge.isSessionUsable && bridge.canCaptureCameras && bridge.canPreviewSources;

  const camerasOnActiveScene = (): CameraSource[] => {
    const scene = store.activeScene;
    const sources = store.project?.sources ?? [];
    if (!scene) {
      return [];
    }
    const ids = new Set(scene.elements.flatMap((element) => (element.type === 'camera' ? [element.sourceId] : [])));
    return sources.filter((source): source is CameraSource => source.type === 'camera' && ids.has(source.id));
  };

  const rateFor = (source: CameraSource): number =>
    requestedCaptureFrameRate(source, sourceCaptureFrameRate(store.project));

  watch(
    () =>
      `${bridgeShowsCameras()}|` +
      camerasOnActiveScene()
        .map((source) => `${source.id}:${source.deviceId ?? ''}:${rateFor(source)}`)
        .join('|'),
    async () => {
      const token = ++generation;
      if (bridgeShowsCameras()) {
        let released = false;
        for (const sourceId of heldCameraPreviewSourceIds()) {
          released = releaseCameraPreviewStream(sourceId) || released;
        }
        if (released) {
          onChange();
        }
        return;
      }
      for (const source of camerasOnActiveScene()) {
        const deviceId = source.deviceId ?? '';
        if (isBridgeCameraId(deviceId)) {
          // Picked from Bridge's list: the browser cannot open it. The canvas asks for Bridge.
          if (releaseCameraPreviewStream(source.id)) {
            onChange();
          }
          continue;
        }
        const frameRate = rateFor(source);
        const existing = peekCameraPreviewStream(source.id);
        const live = existing?.getVideoTracks().some((track) => track.readyState === 'live') ?? false;
        if (live && cameraPreviewDeviceId(source.id) === deviceId) {
          void Promise.all(
            (existing?.getVideoTracks() ?? []).map((track) =>
              track.applyConstraints({ frameRate: { ideal: frameRate, max: frameRate } }).catch(() => undefined),
            ),
          );
          continue;
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
              frameRate: { ideal: frameRate, max: frameRate },
            },
          });
          if (token !== generation) {
            for (const track of stream.getTracks()) {
              track.stop();
            }
            return;
          }
          holdCameraPreviewStream(source.id, deviceId, stream);
          onChange();
        } catch (error) {
          console.warn('[studio] Camera preview failed:', error);
        }
      }
    },
    { immediate: true },
  );

  onScopeDispose(() => {
    generation += 1;
    releaseCameraPreviewStreams();
  });
}
