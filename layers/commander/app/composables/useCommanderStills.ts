import { computed, onScopeDispose } from 'vue';

import { peekCameraPreviewStream } from '../../../studio/app/components/properties-inspector/camera-preview-stream';
import { useBridgeConnectionStore } from '../../../studio/app/store/bridge-connection.store';
import { STILL_EVERY_MS, stillsDue, wantedStills } from '../application/commander-stills';
import { stillOfVideo } from '../infrastructure/key-picture-renderer';
import { KEY_SIDE } from '../models/commander-picture.domain';
import { useCommanderStore } from '../store/commander.store';
import { useCommanderPicturesStore } from '../store/commander-pictures.store';
import { useCommanderProfileStore } from '../store/commander-profile.store';

const TICK_MS = 100;
const FETCH_TIMEOUT_MS = 2000;

/** Pictures of cameras for the deck keys that show them now. Mount once, below `StudioWorkspace`. */
export function useCommanderStills(): void {
  const commander = useCommanderStore();
  const profiles = useCommanderProfileStore();
  const pictures = useCommanderPicturesStore();
  const bridge = useBridgeConnectionStore();
  const bridgeUrl = String(useRuntimeConfig().public.bridgeUrl);
  const videos = new Map<string, HTMLVideoElement>();
  const askedAt = new Map<string, number>();
  let number = 0;
  let busy = false;

  const onKeys = computed(() => wantedStills(commander.device, profiles.saved));
  /** With the cameras that only the picture of the set in Studio shows. */
  const wanted = computed(() => {
    const every = new Map(onKeys.value);
    for (const sourceId of pictures.watched.keys()) {
      every.set(sourceId, every.get(sourceId) ?? STILL_EVERY_MS);
    }
    return every;
  });

  const fromBridge = async (sourceId: string): Promise<Uint8Array<ArrayBuffer> | null> => {
    const url = new URL(`/sources/${encodeURIComponent(sourceId)}.jpg`, bridgeUrl);
    url.searchParams.set('size', String(KEY_SIDE));
    const answer = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    return answer.ok ? new Uint8Array(await answer.arrayBuffer()) : null;
  };

  /** A camera the editor has opened in this page. */
  const fromPage = async (sourceId: string): Promise<Uint8Array<ArrayBuffer> | null> => {
    const stream = peekCameraPreviewStream(sourceId);
    if (!stream) {
      return null;
    }
    let video = videos.get(sourceId);
    if (video?.srcObject !== stream) {
      video ??= document.createElement('video');
      video.muted = true;
      video.srcObject = stream;
      videos.set(sourceId, video);
      await video.play();
    }
    return stillOfVideo(video);
  };

  async function step() {
    const now = Date.now();
    const [sourceId] = stillsDue(wanted.value, askedAt, now);
    if (busy || !sourceId) {
      return;
    }
    busy = true;
    askedAt.set(sourceId, now);
    try {
      const jpeg = await (bridge.isSessionUsable && bridge.givesSourceStills
        ? fromBridge(sourceId)
        : fromPage(sourceId));
      if (jpeg) {
        pictures.showStill(sourceId, jpeg);
        if (onKeys.value.has(sourceId)) {
          // Seconds since 1970, so a page that was loaded again goes on above the numbers of the last one.
          number = Math.max(number + 1, Math.floor(now / 1000));
          await commander.sendStill(sourceId, number, jpeg);
        }
      }
    } catch {
      // No picture this time. The key marks an old one by itself, and the next turn tries again.
    } finally {
      busy = false;
    }
  }

  const timer = setInterval(() => void step(), TICK_MS);
  onScopeDispose(() => {
    clearInterval(timer);
    for (const video of videos.values()) {
      video.srcObject = null;
    }
  });
}
