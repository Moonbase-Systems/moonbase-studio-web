<script setup lang="ts">
import LandingLabel from '../landing-label/LandingLabel.vue';
import LandingSceneAnchor from '../landing-scene-anchor/LandingSceneAnchor.vue';
import LandingRocketLines from './LandingRocketLines.vue';

const { t } = useI18n();
</script>

<template>
  <div class="gap-md border-line p-md relative flex flex-col border lg:flex-[0_1_34rem]">
    <BaseFrameBrackets />
    <LandingLabel tone="bright">{{ t('landing.system.rocket.label') }}</LandingLabel>
    <div class="gap-md flex">
      <LandingSceneAnchor
        scene="system-rocket"
        class="shrink-0"
      >
        <svg
          viewBox="0 0 120 400"
          class="stroke-on-surface h-[30rem] w-auto lg:h-[38rem]"
          fill="none"
          stroke-width="1"
          aria-hidden="true"
        >
          <g
            data-scene-rocket
            data-scene-static
          >
            <LandingRocketLines />
          </g>
          <path
            class="stroke-accent"
            stroke-dasharray="6 4"
            d="M48 348 V384 M60 348 V396 M72 348 V384"
            data-scene-static
          />
        </svg>
      </LandingSceneAnchor>
      <div class="pb-xxx-sm pt-xxxx-lg flex flex-col justify-between">
        <LandingLabel>{{ t('landing.system.rocket.cockpit') }}</LandingLabel>
        <LandingLabel>{{ t('landing.system.rocket.control') }}</LandingLabel>
        <LandingLabel tone="accent">{{ t('landing.system.rocket.engine') }}</LandingLabel>
      </div>
    </div>
  </div>
</template>
