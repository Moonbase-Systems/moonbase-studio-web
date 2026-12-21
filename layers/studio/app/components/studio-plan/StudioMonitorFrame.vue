<script setup lang="ts">
import { planLabelClass } from './studio-plan-classes';

defineProps<{
  label: string;
  /** The state as a word. */
  state: string;
  /** Text colour of the state word. */
  stateClass: string;
  /** Green corner brackets: Program on air. */
  active: boolean;
  /** Announce changes of the state word. */
  announce?: boolean;
}>();

const id = useId();
</script>

<template>
  <BaseFrame
    as="section"
    :aria-labelledby="id"
    :active="active"
    corners="diagonal"
    tone="accent"
    class="p-md gap-xxx-sm flex min-h-0 flex-col"
  >
    <div class="gap-x-sm flex items-baseline justify-between">
      <span
        :id="id"
        :class="planLabelClass"
      >
        {{ label }}
      </span>
      <span
        class="text-label font-mono uppercase"
        :class="stateClass"
        :aria-live="announce ? 'polite' : undefined"
      >
        {{ state }}
      </span>
    </div>
    <div class="relative min-h-0 flex-1">
      <slot />
    </div>
    <p
      :class="planLabelClass"
      class="truncate"
    >
      <slot name="caption" />
    </p>
  </BaseFrame>
</template>
