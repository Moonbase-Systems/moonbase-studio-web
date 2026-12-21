<script setup lang="ts">
import LandingLabel from '../landing-label/LandingLabel.vue';
import type { LandingSectionIntroProps } from '.';

const props = withDefaults(defineProps<LandingSectionIntroProps>(), { state: undefined, textWidth: 'default' });
</script>

<template>
  <div class="gap-xx-lg flex flex-col">
    <div class="gap-x-xx-lg gap-y-xxx-sm flex flex-wrap">
      <LandingLabel>{{ props.label }}</LandingLabel>
      <LandingLabel
        v-if="props.state"
        tone="warning"
      >
        {{ props.state }}
      </LandingLabel>
    </div>
    <h2
      :id="props.headingId"
      class="text-landing-heading text-on-surface lg:text-landing-heading-lg"
    >
      {{ props.title }}
    </h2>
    <p
      class="text-body-md text-on-surface-dim lg:text-body-lg"
      :class="props.textWidth === 'wide' ? 'lg:max-w-[64rem]' : 'lg:max-w-[52rem]'"
    >
      {{ props.text }}
    </p>
  </div>
</template>
