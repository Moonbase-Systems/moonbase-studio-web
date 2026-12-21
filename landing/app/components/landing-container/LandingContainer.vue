<script setup lang="ts">
import type { LandingContainerProps } from '.';

const props = withDefaults(defineProps<LandingContainerProps>(), { as: 'div' });
</script>

<template>
  <component
    :is="props.as"
    class="px-xx-lg lg:px-xxxx-lg mx-auto w-full max-w-[120rem]"
  >
    <slot />
  </component>
</template>
