<script setup lang="ts">
import { GITHUB_ORG_URL, STUDIO_APP_URL } from '../../constants/links';
import LandingButton from '../landing-button/LandingButton.vue';
import LandingContainer from '../landing-container/LandingContainer.vue';
import LandingLabel from '../landing-label/LandingLabel.vue';
import LandingMedia from '../landing-media/LandingMedia.vue';

const { t } = useI18n();
</script>

<template>
  <section
    aria-labelledby="finale-title"
    class="border-line relative min-h-[70rem] overflow-hidden border-t lg:min-h-[76rem]"
  >
    <LandingMedia
      media="landing"
      :alt="t('landing.finale.alt')"
      position="bottom"
      position-lg="top"
      class="absolute inset-0"
    />
    <LandingContainer
      class="gap-md lg:gap-xx-lg relative flex flex-col py-[5.6rem] lg:items-center lg:py-[9.6rem] lg:text-center"
    >
      <LandingLabel tone="bright">{{ t('landing.finale.label') }}</LandingLabel>
      <h2
        id="finale-title"
        class="text-landing-heading text-on-surface lg:text-landing-heading-xl"
      >
        {{ t('landing.finale.title') }}
      </h2>
      <div class="gap-md flex flex-col lg:flex-row lg:flex-wrap lg:justify-center">
        <LandingButton
          :href="STUDIO_APP_URL"
          variant="primary"
          full-width-on-mobile
        >
          {{ t('landing.common.openStudio') }}
        </LandingButton>
        <LandingButton
          href="#download"
          visibility="desktop"
          full-width-on-mobile
        >
          {{ t('landing.common.downloadBridge') }}
        </LandingButton>
        <LandingButton
          :href="GITHUB_ORG_URL"
          full-width-on-mobile
        >
          {{ t('landing.common.github') }}
        </LandingButton>
      </div>
      <LandingLabel tone="bright">{{ t('landing.finale.license') }}</LandingLabel>
    </LandingContainer>
  </section>
</template>
