<script lang="ts" setup>
import LandingFooter from '../components/landing-footer/LandingFooter.vue';
import LandingHeader from '../components/landing-header/LandingHeader.vue';

const { t } = useI18n();
</script>

<template>
  <LandingHeader />
  <main
    id="main"
    class="flex min-h-[60rem] flex-col items-center justify-center gap-[2.4rem] px-[2.4rem] text-center"
  >
    <BrandLogo size="large" />
    <h1>{{ t('landing.placeholder.title') }}</h1>
  </main>
  <LandingFooter />
</template>
