<!-- eslint-disable vue/multi-word-component-names -->
<script lang="ts" setup>
const { t } = useI18n();
</script>

<template>
  <main class="flex min-h-[100svh] flex-col items-center justify-center gap-[2.4rem] px-[2.4rem] text-center">
    <BrandLogo size="large" />
    <h1>{{ t('landing.placeholder.title') }}</h1>
  </main>
</template>
