<script setup lang="ts">
import { GITHUB_ORG_URL } from '../../constants/links';
import LandingContainer from '../landing-container/LandingContainer.vue';
import { LANDING_NAV_LINK, LANDING_NAV_SECTIONS } from '../landing-header';
import LandingLanguageLink from '../landing-header/LandingLanguageLink.vue';
import LandingLabel from '../landing-label/LandingLabel.vue';

const { t } = useI18n();
</script>

<template>
  <footer class="border-line border-t">
    <LandingContainer
      class="gap-xxx-sm py-xx-lg lg:gap-x-xxxx-lg lg:py-xxxx-lg flex flex-col lg:flex-row lg:flex-wrap lg:items-center"
    >
      <BrandLogo
        size="small"
        class="min-h-[4.4rem] lg:mr-auto"
      />
      <nav
        :aria-label="t('landing.footer.label')"
        class="gap-x-xx-lg lg:gap-x-xxxx-lg flex flex-wrap"
      >
        <a
          v-for="section in LANDING_NAV_SECTIONS"
          :key="section"
          :href="`#${section}`"
          class="text-on-surface lg:text-on-surface-dim inline-flex"
          :class="LANDING_NAV_LINK"
        >
          {{ t(`landing.nav.${section}`) }}
        </a>
        <a
          :href="GITHUB_ORG_URL"
          class="text-on-surface lg:text-on-surface-dim inline-flex"
          :class="LANDING_NAV_LINK"
        >
          {{ t('landing.common.github') }}
        </a>
      </nav>
      <LandingLanguageLink class="lg:text-on-surface-dim hidden lg:inline-flex" />
      <LandingLabel
        as="p"
        class="lg:basis-full"
      >
        {{ t('landing.footer.credit') }}
      </LandingLabel>
      <p class="text-body-sm text-on-surface-dim lg:basis-full">{{ t('landing.footer.disclaimer') }}</p>
    </LandingContainer>
  </footer>
</template>
