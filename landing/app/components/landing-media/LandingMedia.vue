<script setup lang="ts">
import { LANDING_MEDIA } from '../../constants/media';
import type { LandingMediaPosition, LandingMediaProps } from '.';

const props = withDefaults(defineProps<LandingMediaProps>(), { position: 'center', positionLg: undefined });

const POSITION: Record<LandingMediaPosition, string> = {
  center: 'object-center',
  top: 'object-top',
  bottom: 'object-bottom',
};
const POSITION_LG: Record<LandingMediaPosition, string> = {
  center: 'lg:object-center',
  top: 'lg:object-top',
  bottom: 'lg:object-bottom',
};

const source = computed(() => LANDING_MEDIA[props.media]);
</script>

<template>
  <!-- Part D swaps the img for a video; the wrapper stays. Size and position come from the caller. -->
  <div class="overflow-hidden">
    <img
      :src="source.poster"
      :width="source.width"
      :height="source.height"
      :alt="props.alt"
      loading="lazy"
      decoding="async"
      class="block size-full object-cover"
      :class="[POSITION[props.position], props.positionLg ? POSITION_LG[props.positionLg] : '']"
    />
  </div>
</template>
