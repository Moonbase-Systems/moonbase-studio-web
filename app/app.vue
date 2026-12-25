<script setup lang="ts">
import { provideSSRWidth } from '@vueuse/core';

import { useThemeHead } from '#layers/moonbase-core/app/composables/useTheme';

import { SSR_WIDTH } from './constants/ssr-width';

provideSSRWidth(SSR_WIDTH);
useThemeHead();
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
