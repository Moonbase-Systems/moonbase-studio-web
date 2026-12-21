<script lang="ts" setup>
import LandingFooter from '../components/landing-footer/LandingFooter.vue';
import LandingHeader from '../components/landing-header/LandingHeader.vue';
import LandingBridge from '../components/landing-sections/LandingBridge.vue';
import LandingCommander from '../components/landing-sections/LandingCommander.vue';
import LandingFinale from '../components/landing-sections/LandingFinale.vue';
import LandingHero from '../components/landing-sections/LandingHero.vue';
import LandingLaunch from '../components/landing-sections/LandingLaunch.vue';
import LandingStudio from '../components/landing-sections/LandingStudio.vue';
import LandingSystem from '../components/landing-sections/LandingSystem.vue';
import LandingTransition from '../components/landing-sections/LandingTransition.vue';
import LandingStage from '../components/landing-stage/LandingStage.vue';

const { t } = useI18n();

// The template keeps one root node, without even a comment beside it: the page transition of the core needs it.

useSeoMeta({
  description: () => t('landing.meta.description'),
  ogTitle: () => t('landing.meta.title'),
  ogDescription: () => t('landing.meta.description'),
  ogType: 'website',
  ogSiteName: () => t('landing.meta.siteName'),
});
</script>

<template>
  <div>
    <LandingHeader />
    <main id="main">
      <LandingHero />
      <LandingLaunch />
      <LandingSystem />
      <LandingStudio />
      <LandingTransition
        media="separation"
        scene="separation"
        :label="t('landing.separation.label')"
        :line="t('landing.separation.line')"
        :alt="t('landing.separation.alt')"
      />
      <LandingBridge />
      <LandingTransition
        media="translunar"
        scene="translunar"
        :label="t('landing.translunar.label')"
        :line="t('landing.translunar.line')"
        :alt="t('landing.translunar.alt')"
      />
      <LandingCommander />
      <LandingFinale />
    </main>
    <LandingFooter />
    <LandingStage />
  </div>
</template>
