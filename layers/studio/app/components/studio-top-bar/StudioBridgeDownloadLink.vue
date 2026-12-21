<script setup lang="ts">
import { bridgeDownloadHref, bridgeDownloadLink, bridgePlatform } from '../../application/bridge-download';
import { isBridgeOutdated } from '../../application/bridge-version';
import { useBridgeRelease } from '../../composables/useBridgeRelease';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';

interface Props {
  /** `download`: no Bridge or an unusable one. `update`: Bridge runs, an older one. */
  variant: 'download' | 'update';
}

const props = defineProps<Props>();

const { t } = useI18n();
const config = useRuntimeConfig();
const bridge = useBridgeConnectionStore();
const { release, load } = useBridgeRelease();

// The server and the first paint do not know the browser: both render the release page, so
// hydration agrees. A button mounted later (a popover) reads it at once.
const userAgent = ref<string | null>(
  import.meta.client && !useNuxtApp().isHydrating ? globalThis.navigator.userAgent : null,
);
onMounted(() => {
  userAgent.value = globalThis.navigator.userAgent;
  void load();
});

const link = computed(() =>
  bridgeDownloadLink(config.public.bridgeDownloadUrl, release.value, bridgePlatform(bridge.hello, userAgent.value)),
);

const outdated = computed(() => isBridgeOutdated(bridge.bridgeVersion, release.value?.version ?? null));

const label = computed(() => {
  const version = link.value.version;
  if (props.variant === 'update') {
    return version && outdated.value
      ? t('studio.bridgeDownload.update', { version })
      : t('studio.bridgeDownload.updateUnknown');
  }
  return version ? t('studio.bridgeDownload.downloadVersion', { version }) : t('studio.bridgeDownload.download');
});

const windowsOnly = computed(() => (link.value.packaged ? null : t('studio.bridgeDownload.windowsOnly')));

/** What a screen reader hears: the label, and where the link opens. An override may lead elsewhere than GitHub. */
const ariaLabel = computed(() =>
  bridgeDownloadHref(config.public.bridgeDownloadUrl)
    ? `${label.value} ${t('studio.bridgeDownload.opensNewTab')}`
    : `${label.value} ${t('studio.bridgeDownload.opensGithub')}`,
);

const anchorClass =
  'border-accent text-accent px-x-sm focus-visible:ring-accent h-control flex items-center border outline-none focus-visible:ring-2';
</script>

<template>
  <a
    v-if="variant === 'update'"
    :href="link.href"
    target="_blank"
    rel="noopener noreferrer"
    :class="[anchorClass, 'text-label shrink-0 font-mono uppercase']"
    :title="windowsOnly ?? undefined"
    :aria-description="windowsOnly ?? undefined"
    :aria-label="ariaLabel"
  >
    {{ label }}
  </a>
  <template v-else>
    <a
      :href="link.href"
      target="_blank"
      rel="noopener noreferrer"
      :class="[anchorClass, 'text-body-sm font-sans']"
      :aria-label="ariaLabel"
    >
      {{ label }}
    </a>
    <!-- Full width: in a flex row with `flex-wrap` the sentence takes its own line below the link. -->
    <p
      v-if="windowsOnly"
      class="text-body-sm text-on-surface-dim order-last w-full font-sans"
    >
      {{ windowsOnly }}
    </p>
  </template>
</template>
