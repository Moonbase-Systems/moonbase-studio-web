import { watch } from 'vue';

import { bridgeCanShowScreen, bridgeSourcePreviewUrl } from '../application/bridge-screen-preview';
import {
  holdScreenPreviewStream,
  releaseScreenPreviewStream,
} from '../components/properties-inspector/screen-preview-stream';
import { createBridgeScreenStream } from '../infrastructure/bridge/bridge-screen-stream';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';

/** The Bridge preview each screen source shows now, with the display it was opened for. */
const attached = new Map<string, { displayId: string; dispose: () => void }>();

/** Shows `sourceId` from Bridge. Does nothing when it already shows the same display. */
export function attachBridgeScreen(baseUrl: string, sourceId: string, displayId: string): void {
  if (attached.get(sourceId)?.displayId === displayId) {
    return;
  }
  detachBridgeScreen(sourceId);
  const { stream, dispose } = createBridgeScreenStream({
    url: (attempt) => bridgeSourcePreviewUrl(baseUrl, sourceId, { attempt }),
  });
  attached.set(sourceId, { displayId, dispose });
  holdScreenPreviewStream(sourceId, stream);
}

/** Stops showing `sourceId` from Bridge. */
export function detachBridgeScreen(sourceId: string): void {
  const entry = attached.get(sourceId);
  if (!entry) {
    return;
  }
  attached.delete(sourceId);
  entry.dispose();
  releaseScreenPreviewStream(sourceId);
}

/**
 * While Bridge is connected and serves previews, every screen source of the document that names
 * a display Bridge lists is shown from Bridge. Without Bridge the previews stop, and the
 * browser's own capture (`getDisplayMedia`) stays what it was.
 */
export function useBridgeScreenSources() {
  const bridge = useBridgeConnectionStore();
  const store = useStudioSessionStore();
  const config = useRuntimeConfig();

  watch(
    () => ({
      usable: bridge.isSessionUsable && bridge.canPreviewSources,
      devices: bridge.devices,
      sources: store.project?.sources,
    }),
    ({ usable, devices, sources }) => {
      const wanted = new Map<string, string>();
      if (usable) {
        for (const source of sources ?? []) {
          if (source.type === 'screen' && source.displayId && bridgeCanShowScreen(source, devices)) {
            wanted.set(source.id, source.displayId);
          }
        }
      }
      for (const sourceId of [...attached.keys()]) {
        if (!wanted.has(sourceId)) {
          detachBridgeScreen(sourceId);
        }
      }
      for (const [sourceId, displayId] of wanted) {
        attachBridgeScreen(String(config.public.bridgeUrl), sourceId, displayId);
      }
    },
    { immediate: true, deep: false },
  );
}
