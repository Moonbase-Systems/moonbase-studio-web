<script setup lang="ts">
import { bridgeSourcePreviewUrl } from '../../application/bridge-source-preview';
import { studioCameraPreviewState } from '../../application/studio-camera-preview';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { planButtonClass, planLabelClass } from './studio-plan-classes';

const props = defineProps<{ sourceId: string }>();

const { t } = useI18n();
const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();
const config = useRuntimeConfig();

const state = computed(() =>
  studioCameraPreviewState({
    sourceId: props.sourceId,
    sourceExists: store.project?.sources.some((source) => source.id === props.sourceId) ?? false,
    connected: bridge.isOnline,
    canPreviewSources: bridge.canPreviewSources,
    loadedProjectId: bridge.loadedProjectId,
    projectId: store.project?.id ?? '',
  }),
);

const pageVisible = ref(true);
const failed = ref(false);
const attempt = ref(0);
const image = ref<HTMLImageElement | null>(null);

/** Bridge keeps a stream open for as long as the picture is read, and has room for 8 of them. */
const src = computed(() =>
  state.value === 'live' && pageVisible.value && !failed.value
    ? bridgeSourcePreviewUrl(String(config.public.bridgeUrl), props.sourceId, {
        width: 480,
        fps: 10,
        attempt: attempt.value,
      })
    : null,
);

const message = computed(() => {
  if (failed.value) {
    return t('studio.plan.preview.failed');
  }
  switch (state.value) {
    case 'no-source':
      return t('studio.plan.preview.noSource');
    case 'offline':
      return t('studio.plan.preview.offline');
    case 'unsupported':
      return t('studio.plan.preview.unsupported');
    case 'other-project':
      return t('studio.plan.preview.otherProject');
    default:
      return null;
  }
});

// The picture goes away or is replaced (page hidden, Bridge gone, failure, other source): close the stream.
watch(src, () => {
  // Runs before the DOM changes: `image` is still the element being replaced or removed.
  // The attribute goes away, not the value: an empty `src` fires `error`.
  image.value?.removeAttribute('src');
});

function onError(event: Event) {
  if (src.value && event.target === image.value) {
    failed.value = true;
  }
}

watch(
  () => props.sourceId,
  () => {
    failed.value = false;
    attempt.value = 0;
  },
);

function retry() {
  attempt.value += 1;
  failed.value = false;
}

function onVisibility() {
  pageVisible.value = document.visibilityState === 'visible';
}

onMounted(() => document.addEventListener('visibilitychange', onVisibility));
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility);
  // Removing the element may not close the stream in every browser. Dropping the address does.
  image.value?.removeAttribute('src');
});
</script>

<template>
  <div class="gap-xxx-sm flex flex-col">
    <div class="border-line bg-surface relative aspect-video border">
      <BaseFrameBrackets corners="all" />
      <img
        v-if="src"
        ref="image"
        :key="src"
        :src="src"
        :alt="t('studio.plan.preview.alt')"
        class="absolute inset-0 block size-full object-contain"
        @error="onError"
      />
      <div
        v-if="message"
        class="gap-xxx-sm p-md absolute inset-0 flex flex-col items-center justify-center text-center"
      >
        <p class="text-body-sm text-on-surface-dim">{{ message }}</p>
        <button
          v-if="failed"
          type="button"
          :class="planButtonClass"
          @click="retry"
        >
          {{ t('studio.plan.preview.retry') }}
        </button>
      </div>
    </div>
    <span :class="planLabelClass">{{ t('studio.plan.preview.label') }}</span>
  </div>
</template>
