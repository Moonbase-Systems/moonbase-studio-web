import { onMounted, onScopeDispose, ref, watch } from 'vue';

import { previewableSources, wantedBridgePreviews } from '../application/bridge-preview-demand';
import { type BridgePreviewSupport, bridgeSourcePreviewUrl } from '../application/bridge-source-preview';
import {
  type BridgePreviewFeed,
  createBridgePreviewFeed,
  holdBridgePreview,
  releaseBridgePreview,
} from '../infrastructure/bridge/bridge-preview-feed';
import type { SourceId } from '../models/ids.domain';
import { outputFrame } from '../models/output-profile.domain';
import { type PreviewWireFormat, previewWireFormat } from '../models/preview-transport.domain';
import { sourcePreviewFrameRate } from '../models/project-frame-rates';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { usePreviewTransport } from './usePreviewTransport';

/** Whether the editor canvas is on screen. The `program` monitor layout hides it. */
export const editorCanvasShown = ref(true);

/** The monitor frame reports here when it shows or hides the editor pane. */
export function noteEditorCanvasShown(shown: boolean): void {
  editorCanvasShown.value = shown;
}

type HeldFeed = { fps: number; format: PreviewWireFormat; feed: BridgePreviewFeed };

/**
 * Shows the document's sources from Bridge while Bridge is connected and serves previews.
 *
 * Every source Bridge can show gets a feed, which starts paused. Only the sources the active scene
 * shows on the frame read a stream, at most Bridge's limit, and only while the page and the editor
 * canvas are on screen, or while `keepAlive` says so. A paused feed keeps its last picture. A feed
 * is thrown away when its source leaves the document or can no longer be shown, when Bridge goes
 * away, or when the rate or the wire format changes. A new display on the same source keeps the
 * feed: Bridge moves the open stream itself.
 */
export function useBridgeSourcePreviews(options: { keepAlive: () => boolean }): void {
  const bridge = useBridgeConnectionStore();
  const store = useStudioSessionStore();
  const config = useRuntimeConfig();
  const { transport } = usePreviewTransport();
  const feeds = new Map<SourceId, HeldFeed>();
  /** Changes when a feed is added or removed, so the activity below is decided again. */
  const revision = ref(0);
  const pageVisible = ref(typeof document === 'undefined' || document.visibilityState === 'visible');

  const support = (): BridgePreviewSupport => ({
    preview: bridge.canPreviewSources,
    kinds: [
      ...(bridge.canCaptureScreens ? (['screen'] as const) : []),
      ...(bridge.canCaptureWindows ? (['window'] as const) : []),
      ...(bridge.canCaptureCameras ? (['camera'] as const) : []),
    ],
    portal: bridge.canPickScreen,
  });

  const drop = (sourceId: SourceId): void => {
    feeds.delete(sourceId);
    releaseBridgePreview(sourceId);
  };

  const dropAll = (): void => {
    for (const sourceId of [...feeds.keys()]) {
      drop(sourceId);
    }
  };

  watch(
    () => ({
      usable: bridge.isSessionUsable && bridge.canPreviewSources,
      devices: bridge.devices,
      sources: store.project?.sources,
      fps: sourcePreviewFrameRate(store.project),
      format: previewWireFormat(transport.value, String(config.public.bridgeUrl)),
      support: support(),
    }),
    ({ usable, devices, sources, fps, format, support: offered }) => {
      let changed = false;
      if (!usable) {
        changed = feeds.size > 0;
        dropAll();
      } else {
        const showable = previewableSources(sources ?? [], devices, offered);
        for (const [sourceId, held] of [...feeds]) {
          if (!showable.has(sourceId) || held.fps !== fps || held.format !== format) {
            drop(sourceId);
            changed = true;
          }
        }
        const baseUrl = String(config.public.bridgeUrl);
        for (const sourceId of showable.keys()) {
          if (feeds.has(sourceId)) {
            continue;
          }
          const feed = createBridgePreviewFeed({
            url: (attempt, wire) => bridgeSourcePreviewUrl(baseUrl, sourceId, { attempt, fps, format: wire }),
            format,
          });
          feeds.set(sourceId, { fps, format, feed });
          holdBridgePreview(sourceId, feed);
          changed = true;
        }
      }
      if (changed) {
        revision.value += 1;
      }
    },
    { immediate: true, deep: false },
  );

  watch(
    () => ({
      scene: store.activeScene,
      sources: store.project?.sources,
      devices: bridge.devices,
      frame: outputFrame(store.project),
      support: support(),
      allowed: (pageVisible.value && editorCanvasShown.value) || options.keepAlive(),
      revision: revision.value,
    }),
    ({ scene, sources, devices, frame, support: offered, allowed }) => {
      const wanted = new Set(
        allowed
          ? wantedBridgePreviews({ scene: scene ?? null, sources: sources ?? [], devices, frame, support: offered })
          : [],
      );
      // Pause first, so a slot is free on Bridge before another preview asks for it.
      for (const [sourceId, held] of feeds) {
        if (!wanted.has(sourceId)) {
          held.feed.setActive(false);
        }
      }
      for (const [sourceId, held] of feeds) {
        if (wanted.has(sourceId)) {
          held.feed.setActive(true);
        }
      }
    },
    { immediate: true, deep: false },
  );

  const onVisibility = (): void => {
    pageVisible.value = document.visibilityState === 'visible';
  };

  onMounted(() => {
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
  });

  onScopeDispose(() => {
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
    dropAll();
  });
}
