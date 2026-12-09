import { watch } from 'vue';

import { bridgeCanShowScreen, bridgeSourcePreviewUrl } from '../application/bridge-screen-preview';
import {
  createBridgePreviewFeed,
  holdBridgePreview,
  releaseBridgePreview,
} from '../infrastructure/bridge/bridge-preview-feed';
import { type PreviewWireFormat, previewWireFormat } from '../models/preview-transport.domain';
import { sourcePreviewFrameRate } from '../models/project-frame-rates';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { usePreviewTransport } from './usePreviewTransport';

/** The Bridge preview each screen source shows now, with the display it was opened for. */
const attached = new Map<string, { displayId: string; fps: number; format: PreviewWireFormat; dispose: () => void }>();

/**
 * Shows `sourceId` from Bridge. Does nothing when it already shows the same display at the same
 * rate and in the same wire format.
 */
export function attachBridgeScreen(
  baseUrl: string,
  sourceId: string,
  displayId: string,
  fps: number,
  format: PreviewWireFormat = 'jpeg',
): void {
  const current = attached.get(sourceId);
  if (current?.displayId === displayId && current.fps === fps && current.format === format) {
    return;
  }
  detachBridgeScreen(sourceId);
  const feed = createBridgePreviewFeed({
    url: (attempt, wire) => bridgeSourcePreviewUrl(baseUrl, sourceId, { attempt, fps, format: wire }),
    format,
    fps,
  });
  attached.set(sourceId, { displayId, fps, format, dispose: () => releaseBridgePreview(sourceId) });
  holdBridgePreview(sourceId, feed);
}

/** Stops showing `sourceId` from Bridge. */
export function detachBridgeScreen(sourceId: string): void {
  const entry = attached.get(sourceId);
  if (!entry) {
    return;
  }
  attached.delete(sourceId);
  entry.dispose();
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
  const { transport } = usePreviewTransport();

  watch(
    () => ({
      usable: bridge.isSessionUsable && bridge.canPreviewSources,
      devices: bridge.devices,
      sources: store.project?.sources,
      fps: sourcePreviewFrameRate(store.project),
      format: previewWireFormat(transport.value, String(config.public.bridgeUrl)),
    }),
    ({ usable, devices, sources, fps, format }) => {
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
        attachBridgeScreen(String(config.public.bridgeUrl), sourceId, displayId, fps, format);
      }
    },
    { immediate: true, deep: false },
  );
}
