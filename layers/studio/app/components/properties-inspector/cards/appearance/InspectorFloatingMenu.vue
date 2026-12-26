<script setup lang="ts">
import { cn } from '~/utils/index';

import { inspectorMenuPanelClass } from '../../inspector-control-classes';

const props = defineProps<{
  /** The button that opened the menu. Focus returns to it. */
  anchor: HTMLElement;
  /** Panel width in CSS pixels. Without it the panel is as wide as the anchor. */
  width?: number;
  label: string;
  /** Tab moves between the controls of the panel. Without it Tab closes a plain list of choices. */
  keepOnTab?: boolean;
}>();

const emit = defineEmits<{
  close: [];
}>();

const { t } = useI18n();

const EDGE = 8;
const GAP = 4;

const panel = ref<HTMLElement | null>(null);
const style = ref<Record<string, string>>({ left: '0px', top: '0px' });

/** Below the anchor, right edges aligned; above it when there is more room there. */
function place() {
  const rect = props.anchor.getBoundingClientRect();
  const width = props.width ?? rect.width;
  const height = panel.value?.scrollHeight ?? 0;
  const below = window.innerHeight - rect.bottom - GAP - EDGE;
  const above = rect.top - GAP - EDGE;
  const openBelow = height <= below || below >= above;
  style.value = {
    left: `${Math.max(EDGE, Math.min(rect.right - width, window.innerWidth - width - EDGE))}px`,
    width: `${width}px`,
    maxHeight: `${openBelow ? below : above}px`,
    ...(openBelow ? { top: `${rect.bottom + GAP}px` } : { bottom: `${window.innerHeight - rect.top + GAP}px` }),
  };
}

/** A panel whose content grows may no longer fit where it opened. */
let resize: ResizeObserver | null = null;

onMounted(async () => {
  place();
  if (panel.value) {
    resize = new ResizeObserver(place);
    resize.observe(panel.value);
  }
  await nextTick();
  panel.value?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
});

onBeforeUnmount(() => {
  resize?.disconnect();
  if (panel.value?.contains(document.activeElement)) {
    props.anchor.focus({ preventScroll: true });
  }
});

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    emit('close');
  }
}

const onResize = () => emit('close');

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true);
  window.addEventListener('resize', onResize);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true);
  window.removeEventListener('resize', onResize);
});
</script>

<template>
  <Teleport to="body">
    <button
      type="button"
      tabindex="-1"
      class="fixed inset-0 z-40 cursor-default bg-transparent"
      :aria-label="t('studio.document.cancel')"
      @click="emit('close')"
    />
    <div
      ref="panel"
      role="group"
      :aria-label="label"
      :class="cn(inspectorMenuPanelClass, 'overflow-y-auto')"
      :style="style"
      @keydown.tab="!keepOnTab && emit('close')"
    >
      <slot />
    </div>
  </Teleport>
</template>
