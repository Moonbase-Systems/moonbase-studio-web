<script setup lang="ts">
import { launchDots, launchFanPath, launchScanLines } from '../../utils/hologram-geometry';
import LandingRocketLines from './LandingRocketLines.vue';

const { t } = useI18n();

const scanLines = launchScanLines();
const fan = launchFanPath();
const dots = launchDots();
</script>

<template>
  <svg
    viewBox="0 0 800 460"
    role="img"
    :aria-label="t('landing.launch.drawing')"
    class="block h-[24rem] w-full lg:h-[46rem]"
    fill="none"
    stroke-width="1"
  >
    <path
      v-for="y in scanLines"
      :key="y"
      class="stroke-line"
      :d="`M0 ${y} H800`"
    />
    <path
      class="stroke-accent"
      stroke-dasharray="6 6"
      :d="fan"
      data-scene-static
    />
    <g
      class="fill-accent"
      data-scene-static
    >
      <circle
        v-for="(dot, index) in dots"
        :key="index"
        :cx="dot.cx"
        :cy="dot.cy"
        r="1.5"
      />
    </g>
    <g
      transform="translate(340 -60)"
      class="stroke-accent"
      data-scene-rocket
      data-scene-static
    >
      <LandingRocketLines />
    </g>
  </svg>
</template>
