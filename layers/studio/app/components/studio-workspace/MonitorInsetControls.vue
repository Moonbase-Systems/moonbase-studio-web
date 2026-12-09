<script setup lang="ts">
/**
 * Covers the small window of the picture in picture. Dragging moves it, the corner handle
 * resizes it, and a click without movement swaps it with the large window.
 */
const emit = defineEmits<{
  swap: [];
  /** Moved by pixels since the last event. */
  move: [dx: number, dy: number];
  /** The corner moved right by pixels since the last event. */
  resize: [dx: number];
  /** A drag or a resize ended: the place can be stored. */
  settle: [];
}>();

const { t } = useI18n();

/** A drag starts only past this distance, so a shaky click still swaps. */
const DRAG_THRESHOLD = 4;

let gesture: {
  kind: 'move' | 'resize';
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  dragging: boolean;
} | null = null;

function start(kind: 'move' | 'resize', event: PointerEvent) {
  if (event.button !== 0) {
    return;
  }
  // The editor below must not take this as a click on the scene.
  event.stopPropagation();
  (event.currentTarget as Element).setPointerCapture(event.pointerId);
  gesture = {
    kind,
    startX: event.clientX,
    startY: event.clientY,
    lastX: event.clientX,
    lastY: event.clientY,
    dragging: kind === 'resize',
  };
}

function track(event: PointerEvent) {
  if (!gesture) {
    return;
  }
  if (!gesture.dragging) {
    const distance = Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY);
    if (distance < DRAG_THRESHOLD) {
      return;
    }
    gesture.dragging = true;
  }
  const dx = event.clientX - gesture.lastX;
  const dy = event.clientY - gesture.lastY;
  gesture.lastX = event.clientX;
  gesture.lastY = event.clientY;
  if (gesture.kind === 'move') {
    emit('move', dx, dy);
  } else {
    emit('resize', dx);
  }
}

function finish(event: PointerEvent) {
  if (!gesture) {
    return;
  }
  const ended = gesture;
  gesture = null;
  (event.currentTarget as Element).releasePointerCapture?.(event.pointerId);
  if (ended.dragging) {
    emit('settle');
  } else if (ended.kind === 'move') {
    emit('swap');
  }
}

function cancel() {
  if (gesture?.dragging) {
    emit('settle');
  }
  gesture = null;
}

/** Enter and Space swap too; a pointer click is handled on pointer up. */
function onClick(event: MouseEvent) {
  if (event.detail === 0) {
    emit('swap');
  }
}
</script>

<template>
  <button
    type="button"
    class="group/inset focus-visible:ring-accent absolute inset-0 z-30 cursor-move touch-none focus-visible:outline-none focus-visible:ring-2"
    :aria-label="t('studio.preview.layout.swap')"
    :title="t('studio.preview.layout.insetHint')"
    data-monitor-inset
    @pointerdown="start('move', $event)"
    @pointermove="track"
    @pointerup="finish"
    @pointercancel="cancel"
    @click="onClick"
  >
    <span
      class="border-accent pointer-events-none absolute inset-0 border opacity-0 transition-opacity group-hover/inset:opacity-100"
      aria-hidden="true"
    />
    <span
      class="bg-accent absolute bottom-0 right-0 size-[1.2rem] cursor-nwse-resize opacity-0 transition-opacity group-hover/inset:opacity-100 group-focus-visible/inset:opacity-100"
      :aria-label="t('studio.preview.layout.resize')"
      data-monitor-inset-resize
      @pointerdown="start('resize', $event)"
      @pointermove="track"
      @pointerup="finish"
      @pointercancel="cancel"
    />
  </button>
</template>
