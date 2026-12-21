<script setup lang="ts">
import type { LandingSceneAnchorProps } from '.';

const props = withDefaults(defineProps<LandingSceneAnchorProps>(), { as: 'div' });
</script>

<template>
  <!--
    Parts F to I mount one canvas over the page, follow the rectangles of these anchors
    and hide the static drawing in the slot.
  -->
  <component
    :is="props.as"
    :data-landing-scene="props.scene"
  >
    <slot />
  </component>
</template>
