<script setup lang="ts">
import { LANDING_NAV_LINK } from '.';

const { t, locale } = useI18n();
const switchLocalePath = useSwitchLocalePath();

const target = computed(() => (locale.value === 'pl' ? 'en' : 'pl'));
</script>

<template>
  <!-- A plain link: the layout reads lang once, so the other language needs a full page load. -->
  <a
    :href="switchLocalePath(target)"
    :hreflang="target"
    :lang="target"
    :aria-label="t('landing.nav.otherLanguageLabel')"
    :class="LANDING_NAV_LINK"
  >
    {{ t('landing.nav.otherLanguage') }}
  </a>
</template>
