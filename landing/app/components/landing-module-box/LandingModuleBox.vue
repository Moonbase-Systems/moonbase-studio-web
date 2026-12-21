<script setup lang="ts">
import LandingLabel from '../landing-label/LandingLabel.vue';
import type { LandingModuleBoxProps } from '.';

const props = withDefaults(defineProps<LandingModuleBoxProps>(), {
  state: undefined,
  stateTone: 'accent',
  active: false,
});
</script>

<template>
  <div class="gap-xxx-sm border-line bg-surface p-md relative flex flex-col border">
    <BaseFrameBrackets v-if="props.active" />
    <LandingLabel>{{ props.label }}</LandingLabel>
    <p class="text-numeric-md text-on-surface">{{ props.title }}</p>
    <LandingLabel
      v-if="props.state"
      :tone="props.stateTone"
    >
      {{ props.state }}
    </LandingLabel>
  </div>
</template>
