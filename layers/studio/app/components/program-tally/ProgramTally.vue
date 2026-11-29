<script setup lang="ts">
import { cn } from '~/utils/index';

import type { ProgramTallyProps } from '.';

/**
 * Broadcast tally for Program: red, like the lamp on a camera that is cut to air.
 * Green stays the accent for preview and selection, so the two never mix.
 */
const props = withDefaults(defineProps<ProgramTallyProps>(), {
  onAir: false,
  variant: 'chip',
  title: undefined,
});

const rootClass = computed(() =>
  cn(
    'inline-flex shrink-0 items-center gap-xxx-sm whitespace-nowrap font-mono text-label uppercase tracking-label',
    props.variant === 'chip' && 'border px-tiny py-x-tiny leading-none',
    props.variant === 'chip' &&
      (props.onAir ? 'border-error bg-error font-bold text-on-status' : 'border-error/70 text-error'),
    props.variant === 'inline' && (props.onAir ? 'text-error' : 'text-on-surface'),
  ),
);

const lightClass = computed(() =>
  cn(
    'size-xxx-sm shrink-0 rounded-full',
    props.variant === 'chip' && props.onAir ? 'bg-on-status' : 'bg-error',
    props.onAir && 'motion-safe:animate-pulse',
  ),
);
</script>

<template>
  <span
    :class="rootClass"
    :title="title ?? label"
    :aria-label="title ?? label"
    data-program-tally
    :data-on-air="onAir ? '' : undefined"
  >
    <span
      :class="lightClass"
      aria-hidden="true"
    />
    {{ label }}
  </span>
</template>
