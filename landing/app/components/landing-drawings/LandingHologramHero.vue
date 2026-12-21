<script setup lang="ts">
import { heroDiagonalPath, heroScanLines } from '../../utils/hologram-geometry';
import LandingLabel from '../landing-label/LandingLabel.vue';
import LandingRocketLines from './LandingRocketLines.vue';

const { t } = useI18n();

const scanLines = heroScanLines();
const diagonals = heroDiagonalPath();
</script>

<template>
  <figure class="flex flex-col items-center gap-[1.2rem]">
    <svg
      viewBox="0 0 400 600"
      class="h-[32rem] max-w-full lg:h-[56rem]"
      fill="none"
      stroke-width="1"
      aria-hidden="true"
    >
      <g data-scene-static>
        <path
          v-for="y in scanLines"
          :key="y"
          class="stroke-line"
          :d="`M0 ${y} H400`"
        />
      </g>
      <path
        class="stroke-accent-dim"
        :d="`M96 130 V566 M118 130 V566 M96 130 H118 ${diagonals} M118 226 H210 M118 414 H199`"
      />
      <path
        class="stroke-accent"
        d="M40 566 H360 M150 566 V580 H330 V566"
      />
      <g
        transform="translate(140 104) scale(1.35)"
        class="stroke-accent"
        stroke-width="0.9"
        data-scene-rocket
        data-scene-static
      >
        <LandingRocketLines />
      </g>
    </svg>
    <figcaption>
      <LandingLabel tone="accent">{{ t('landing.hero.hologram') }}</LandingLabel>
    </figcaption>
  </figure>
</template>
