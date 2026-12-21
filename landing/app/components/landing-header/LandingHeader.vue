<script setup lang="ts">
import { STUDIO_APP_URL } from '../../constants/links';
import LandingButton from '../landing-button/LandingButton.vue';
import LandingContainer from '../landing-container/LandingContainer.vue';
import { LANDING_NAV_LINK, LANDING_NAV_SECTIONS } from '.';
import LandingLanguageLink from './LandingLanguageLink.vue';

const { t } = useI18n();
</script>

<template>
  <LandingContainer
    id="top"
    as="header"
    class="relative"
  >
    <a
      href="#main"
      class="focus:left-xx-lg focus:top-xxx-sm focus:bg-surface focus:p-xxx-sm focus:text-body-md sr-only focus:not-sr-only focus:absolute focus:z-10"
    >
      {{ t('landing.nav.skip') }}
    </a>
    <nav
      :aria-label="t('landing.nav.label')"
      class="gap-xxx-sm py-xxx-sm lg:gap-x-xxxx-lg lg:py-md flex flex-wrap items-center"
    >
      <a
        href="#top"
        class="mr-auto inline-flex min-h-[4.4rem] items-center"
      >
        <BrandLogo />
      </a>
      <a
        v-for="section in LANDING_NAV_SECTIONS"
        :key="section"
        :href="`#${section}`"
        class="text-on-surface hidden lg:inline-flex"
        :class="LANDING_NAV_LINK"
      >
        {{ t(`landing.nav.${section}`) }}
      </a>
      <LandingLanguageLink class="text-on-surface inline-flex" />
      <a
        href="#system"
        class="text-on-surface inline-flex lg:hidden"
        :class="LANDING_NAV_LINK"
      >
        {{ t('landing.nav.menu') }}
      </a>
      <LandingButton
        :href="STUDIO_APP_URL"
        variant="primary"
        visibility="desktop"
      >
        {{ t('landing.common.openStudio') }}
      </LandingButton>
    </nav>
  </LandingContainer>
</template>
