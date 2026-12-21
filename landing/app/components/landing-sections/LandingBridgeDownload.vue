<script setup lang="ts">
import { useBridgePlatform } from '../../composables/useBridgePlatform';
import { BRIDGE_RELEASES_URL } from '../../constants/links';
import { primaryAssetIndex } from '../../utils/bridge-platform.utils';
import LandingButton from '../landing-button/LandingButton.vue';
import LandingLabel from '../landing-label/LandingLabel.vue';
import type { LandingBridgeDownloadProps } from '.';

const props = defineProps<LandingBridgeDownloadProps>();

const { t } = useI18n();
const { platform } = useBridgePlatform();

const primaryIndex = computed(() => primaryAssetIndex(props.release.assets, platform.value));
</script>

<template>
  <div
    id="download"
    class="gap-md border-line p-xx-lg lg:gap-xx-lg lg:p-xxxx-lg relative flex flex-col border"
  >
    <BaseFrameBrackets corners="all" />
    <div class="gap-md lg:gap-x-xx-lg lg:gap-y-xxx-sm flex flex-col lg:flex-row lg:flex-wrap lg:justify-between">
      <LandingLabel
        as="h3"
        tone="bright"
      >
        {{ t('landing.bridge.download.label') }}
      </LandingLabel>
      <LandingLabel>{{ t('landing.bridge.download.version', { version: props.release.tag }) }}</LandingLabel>
    </div>
    <div class="lg:gap-md hidden lg:flex lg:flex-wrap">
      <LandingButton
        v-for="(asset, index) in props.release.assets"
        :key="asset.fileName"
        :href="asset.url"
        :variant="index === primaryIndex ? 'primary' : 'secondary'"
      >
        {{
          t('landing.bridge.download.asset', {
            platform: `${t(`landing.bridge.os.${asset.os}`)} ${asset.arch}`,
            kind: t(`landing.bridge.download.kind.${asset.kind}`),
          })
        }}
      </LandingButton>
    </div>
    <p class="text-body-sm text-on-surface-dim hidden lg:block">
      {{ t('landing.bridge.download.note') }}
      <a
        :href="BRIDGE_RELEASES_URL"
        class="text-on-surface hover:text-accent underline underline-offset-4"
        >{{ t('landing.bridge.download.allReleases') }}</a
      >
    </p>
    <p class="text-body-md text-on-surface-dim lg:hidden">{{ t('landing.bridge.download.mobileNote') }}</p>
    <LandingButton
      :href="BRIDGE_RELEASES_URL"
      visibility="mobile"
      full-width-on-mobile
    >
      {{ t('landing.bridge.download.allReleases') }}
    </LandingButton>
  </div>
</template>
