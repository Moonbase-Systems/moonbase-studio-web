<script setup lang="ts">
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';

const { t } = useI18n();
const bridge = useBridgeConnectionStore();
const config = useRuntimeConfig();

const pageVisible = ref(true);
const inView = ref(true);
const root = ref<HTMLElement | null>(null);

const show = computed(() => bridge.isSessionUsable && bridge.canPreviewProgram);
const live = computed(() => bridge.rtmpState === 'live');
const playing = computed(() => show.value && pageVisible.value && inView.value);

const src = computed(() => {
  if (!playing.value) {
    return null;
  }
  const url = new URL('/program.mjpeg', String(config.public.bridgeUrl));
  url.searchParams.set('fps', '5');
  url.searchParams.set('width', '320');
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

watch(root, (node) => {
  observer?.disconnect();
  if (node) {
    observer?.observe(node);
  }
});

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility);
  observer?.disconnect();
});
</script>

<template>
  <figure
    v-if="show"
    ref="root"
    class="border-2 bg-black"
    :class="live ? 'border-error' : 'border-line'"
    data-program-monitor
    :data-on-air="live ? '' : undefined"
  >
    <img
      v-if="src"
      :src="src"
      alt=""
      class="block h-auto w-[16rem]"
    />
    <div
      v-else
      class="h-[9rem] w-[16rem]"
    />
    <figcaption class="sr-only">
      {{ live ? t('studio.preview.programMonitorLive') : t('studio.preview.programMonitor') }}
    </figcaption>
  </figure>
</template>
