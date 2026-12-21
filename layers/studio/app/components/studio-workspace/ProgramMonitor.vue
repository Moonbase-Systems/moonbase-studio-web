<script setup lang="ts">
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';

const props = withDefaults(
  defineProps<{
    /** `main` fills a large pane and asks Bridge for a sharper, smoother stream. */
    size?: 'main' | 'inset';
    /** Width over height of the Program frame. */
    aspect?: number;
    /** Red border while on air. The Studio desk draws its own on-air frame and turns it off. */
    tally?: boolean;
  }>(),
  { size: 'main', aspect: 16 / 9, tally: true },
);

const { t } = useI18n();
const bridge = useBridgeConnectionStore();
const config = useRuntimeConfig();

const pageVisible = ref(true);
const inView = ref(true);
const root = ref<HTMLElement | null>(null);

const live = computed(() => bridge.rtmpState === 'live');
const playing = computed(() => pageVisible.value && inView.value);

/** Fits the Program frame in the pane, like the editor preview. */
const frameStyle = computed(() =>
  // The small window is already sized to the Program frame, so the monitor covers it exactly.
  props.size === 'inset'
    ? {}
    : { aspectRatio: String(props.aspect), width: `min(100cqw, calc(100cqh * ${props.aspect}))` },
);

const src = computed(() => {
  if (!playing.value) {
    return null;
  }
  const url = new URL('/program.mjpeg', String(config.public.bridgeUrl));
  // Bridge allows 15 frames a second and 1280 pixels at most.
  url.searchParams.set('fps', props.size === 'main' ? '15' : '10');
  url.searchParams.set('width', props.size === 'main' ? '1280' : '640');
  return url.toString();
});

function onVisibility() {
  pageVisible.value = document.visibilityState === 'visible';
}

let observer: IntersectionObserver | null = null;

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibility);
  if (typeof IntersectionObserver === 'undefined') {
    return;
  }
  observer = new IntersectionObserver((entries) => {
    inView.value = entries.some((entry) => entry.isIntersecting);
  });
  if (root.value) {
    observer.observe(root.value);
  }
});

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility);
  observer?.disconnect();
});
</script>

<template>
  <figure
    ref="root"
    :class="[
      size === 'inset' ? 'absolute inset-0' : 'relative max-h-full max-w-full',
      live && tally ? 'border-error' : 'border-line',
    ]"
    class="m-0 box-border border bg-black"
    :style="frameStyle"
    data-program-monitor
    :data-on-air="live ? '' : undefined"
  >
    <img
      v-if="src"
      :key="src"
      :src="src"
      alt=""
      class="absolute inset-0 block size-full object-contain"
    />
    <figcaption
      v-if="size === 'main'"
      class="text-label gap-x-tiny top-x-sm left-x-sm px-xxx-sm py-tiny pointer-events-none absolute flex items-center bg-black/70 font-mono uppercase"
      :class="live ? 'text-error' : 'text-on-surface-dim'"
    >
      <span
        class="size-[0.6rem] rounded-full"
        :class="live ? 'bg-error' : 'bg-line'"
        aria-hidden="true"
      />
      {{ live ? t('studio.preview.programMonitorLive') : t('studio.preview.programMonitor') }}
    </figcaption>
  </figure>
</template>
