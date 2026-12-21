<script setup lang="ts">
import type { LandingLabelProps, LandingLabelTone } from '.';

const props = withDefaults(defineProps<LandingLabelProps>(), { as: 'span', tone: 'dim' });

const TONES: Record<LandingLabelTone, string> = {
  dim: 'text-on-surface-dim',
  bright: 'text-on-surface',
  accent: 'text-accent',
  warning: 'text-warning',
};
</script>

<template>
  <!-- No display class on purpose: the caller may hide the label per breakpoint. -->
  <component
    :is="props.as"
    class="text-label font-mono uppercase"
    :class="TONES[props.tone]"
  >
    <slot />
  </component>
</template>
