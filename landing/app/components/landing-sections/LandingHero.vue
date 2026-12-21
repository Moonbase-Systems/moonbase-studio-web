<script setup lang="ts">
import { useBridgeRelease } from '../../composables/useBridgeRelease';
import { STUDIO_APP_URL } from '../../constants/links';
import LandingButton from '../landing-button/LandingButton.vue';
import LandingContainer from '../landing-container/LandingContainer.vue';
import LandingHologramHero from '../landing-drawings/LandingHologramHero.vue';
import LandingLabel from '../landing-label/LandingLabel.vue';
import LandingSceneAnchor from '../landing-scene-anchor/LandingSceneAnchor.vue';

const { t } = useI18n();
const { release } = useBridgeRelease();

const platform = computed(() => {
  const [asset] = release.value.assets;
  return asset
    ? t('landing.hero.platform', {
        platform: `${t(`landing.bridge.os.${asset.os}`)} ${asset.arch}`,
        version: release.value.tag,
      })
    : release.value.tag;
});

const MODULES = [
  { id: 'studio', soon: false, active: true },
  { id: 'bridge', soon: false, active: false },
  { id: 'commander', soon: true, active: false },
] as const;
</script>

<template>
  <section aria-labelledby="hero-title">
    <LandingContainer
      class="gap-xxxx-lg py-xx-lg lg:gap-xxx-huge lg:py-xxx-huge flex flex-col justify-end lg:min-h-[82rem]"
    >
      <div
        class="gap-xxxx-lg lg:gap-y-xxx-huge flex flex-col lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-[6.4rem]"
      >
        <div class="gap-xxxx-lg lg:gap-xx-lg flex flex-col lg:flex-[1_1_52rem]">
          <div class="gap-md lg:gap-xx-lg flex flex-col">
            <LandingLabel tone="bright">{{ t('landing.hero.label') }}</LandingLabel>
            <h1
              id="hero-title"
              class="text-landing-hero text-on-surface lg:text-landing-hero-lg"
            >
              {{ t('landing.hero.title') }}
            </h1>
            <p class="text-body-lg text-on-surface-dim lg:text-landing-lead lg:max-w-[62rem]">
              {{ t('landing.hero.lead') }}
            </p>
          </div>
          <div class="lg:gap-md flex flex-col gap-[1.2rem] lg:flex-row lg:flex-wrap lg:items-center">
            <LandingButton
              :href="STUDIO_APP_URL"
              variant="primary"
              full-width-on-mobile
            >
              {{ t('landing.common.openStudio') }}
            </LandingButton>
            <LandingButton
              href="#download"
              full-width-on-mobile
            >
              {{ t('landing.common.downloadBridge') }}
            </LandingButton>
            <LandingLabel
              tone="bright"
              class="hidden lg:block"
            >
              {{ platform }}
            </LandingLabel>
          </div>
        </div>
        <LandingSceneAnchor
          scene="hero-rocket"
          class="order-first lg:order-none lg:flex-[0_1_40rem]"
        >
          <LandingHologramHero />
        </LandingSceneAnchor>
      </div>
      <div class="gap-xxx-sm lg:gap-xx-lg flex flex-col lg:flex-row lg:flex-wrap">
        <a
          v-for="module in MODULES"
          :key="module.id"
          :href="`#${module.id}`"
          class="border-line px-md lg:gap-xxx-sm lg:p-md relative flex min-h-[5.6rem] items-center justify-between gap-[1.2rem] border lg:flex-[1_1_26rem] lg:flex-col lg:items-stretch lg:justify-start"
        >
          <!-- The phone rows have no brackets. -->
          <span
            v-if="module.active"
            class="hidden lg:contents"
          >
            <BaseFrameBrackets />
          </span>
          <LandingLabel
            tone="bright"
            class="lg:text-on-surface-dim"
          >
            {{ t(`landing.products.${module.id}.label`) }}
          </LandingLabel>
          <span class="text-numeric-md text-on-surface hidden lg:block">
            {{ t(`landing.hero.modules.${module.id}.title`) }}
          </span>
          <LandingLabel
            :tone="module.soon ? 'warning' : 'dim'"
            :class="module.soon ? '' : 'lg:text-accent'"
          >
            {{ module.soon ? t('landing.common.comingSoon') : t(`landing.hero.modules.${module.id}.state`) }}
          </LandingLabel>
        </a>
      </div>
    </LandingContainer>
  </section>
</template>
