<script setup lang="ts">
import { type LandingButtonProps, landingButtonVariants } from '.';

const props = withDefaults(defineProps<LandingButtonProps>(), {
  variant: 'secondary',
  fullWidthOnMobile: false,
  visibility: 'always',
  hreflang: undefined,
  lang: undefined,
});
</script>

<template>
  <a
    :href="props.href"
    :hreflang="props.hreflang"
    :lang="props.lang"
    :class="
      landingButtonVariants({
        variant: props.variant,
        visibility: props.visibility,
        fullWidthOnMobile: props.fullWidthOnMobile,
      })
    "
  >
    <slot />
  </a>
</template>
