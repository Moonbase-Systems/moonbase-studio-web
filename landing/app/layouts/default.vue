<!-- eslint-disable vue/multi-word-component-names -->
<script lang="ts" setup>
const head = useLocaleHead();
const { t } = useI18n();
const title = computed(() => t('landing.meta.title'));

useHead({
  htmlAttrs: {
    lang: head.value.htmlAttrs?.lang,
    dir: head.value.htmlAttrs?.dir as 'ltr' | 'rtl' | 'auto' | undefined,
    class: 'theme-dark',
  },
  title,
  link: head.value.link,
  meta: head.value.meta,
  bodyAttrs: {
    class: 'font-sans',
  },
});
</script>

<template>
  <div class="bg-surface text-on-surface min-h-[100svh]">
    <slot />
  </div>
</template>
