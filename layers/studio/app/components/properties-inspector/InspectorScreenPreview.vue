<script setup lang="ts">
import { cn } from '~/utils/index';

import { bridgePreviewCaptionKey } from '../../application/bridge-preview-retry';
import { bridgePreviewRevision, peekBridgePreview } from '../../infrastructure/bridge/bridge-preview-feed';
import type { ScreenElement } from '../../models/scene-elements';
import { reuseScreenSourceOnPick, screenPreviewMessageKey } from '../../playback/screen-recapture';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { inspectorBodyTextClass } from './inspector-control-classes';
import { peekScreenPreviewStream, screenStreamRevision } from './screen-preview-stream';

const props = defineProps<{
  element: ScreenElement;
}>();

const { t } = useI18n();
const store = useStudioSessionStore();
const host = ref<HTMLVideoElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
const failed = ref(false);

const stream = computed(() => {
  void screenStreamRevision.value;
  return peekScreenPreviewStream(props.element.sourceId) ?? null;
});

const feed = computed(() => {
  void bridgePreviewRevision.value;
  return peekBridgePreview(props.element.sourceId);
});

/** The canvas has drawn a picture of the current feed. */
const feedDrawn = ref(false);

/** Shown instead of the canvas until the Bridge preview has a picture. Status changes bump the revision. */
const feedCaption = computed(() => {
  void bridgePreviewRevision.value;
  const current = feed.value;
  if (!current || feedDrawn.value || current.latest()) {
    return null;
  }
  return t(bridgePreviewCaptionKey(current.status()));
});

const savedScreen = computed(() => {
  const source = store.project?.sources.find((item) => item.id === props.element.sourceId);
  return source?.type === 'screen' && reuseScreenSourceOnPick(source);
});

function resume() {
  const video = host.value;
  const current = stream.value;
  if (!video || !current) {
    return;
  }
  // The element keeps its last black frame after a minimised window returns until the stream is attached again.
  video.srcObject = null;
  video.srcObject = current;
  void video.play().catch(() => undefined);
}

watch([canvas, feed], ([board, current], _previous, onCleanup) => {
  if (!board || !current) {
    return;
  }
  const context = board.getContext('2d');
  const draw = (): void => {
    const frame = current.latest();
    if (!context || !frame) {
      return;
    }
    if (board.width !== frame.width || board.height !== frame.height) {
      board.width = frame.width;
      board.height = frame.height;
    }
    if (frame.kind === 'bitmap') {
      context.drawImage(frame.bitmap, 0, 0);
    } else {
      // The reader allocates every body in its own ArrayBuffer, never a shared one.
      const buffer = frame.pixels.buffer as ArrayBuffer;
      const pixels = new Uint8ClampedArray(buffer, frame.pixels.byteOffset, frame.pixels.byteLength);
      context.putImageData(new ImageData(pixels, frame.width, frame.height), 0, 0);
    }
  };
  feedDrawn.value = Boolean(current.latest());
  draw();
  const stop = current.subscribe((frame) => {
    draw();
    if (frame && !feedDrawn.value) {
      feedDrawn.value = true;
    }
  });
  onCleanup(stop);
});

watch([host, stream], ([, current], _previous, onCleanup) => {
  const video = host.value;
  failed.value = false;
  if (!video) {
    return;
  }
  video.srcObject = current;
  if (!current) {
    return;
  }
  void video.play().catch(() => {
    failed.value = true;
  });
  // A minimised window mutes the capture; playback has to pick up again once it returns.
  const tracks = current.getVideoTracks();
  for (const track of tracks) {
    track.addEventListener('unmute', resume);
  }
  onCleanup(() => {
    for (const track of tracks) {
      track.removeEventListener('unmute', resume);
    }
  });
});
</script>

<template>
  <div class="border-line flex h-[88px] w-full max-w-[180px] items-center justify-center overflow-hidden border">
    <canvas
      v-show="feed && !feedCaption"
      ref="canvas"
      class="size-full"
    />
    <p
      v-if="feedCaption"
      :class="cn(inspectorBodyTextClass, 'px-x-sm text-on-surface-dim text-center')"
    >
      {{ feedCaption }}
    </p>
    <video
      v-show="stream && !feed && !failed"
      ref="host"
      class="size-full"
      :style="{ objectFit: element.settings.fitMode }"
      muted
      playsinline
      autoplay
      @error="failed = true"
    />
    <p
      v-if="(!stream && !feed) || failed"
      :class="cn(inspectorBodyTextClass, 'px-x-sm text-on-surface-dim text-center')"
    >
      {{ t(screenPreviewMessageKey(Boolean(stream), savedScreen)) }}
    </p>
  </div>
</template>
