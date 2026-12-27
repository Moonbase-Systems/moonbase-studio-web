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
    <!-- Under the plan (window narrower than 1780 px) the picture keeps 16:9 and sets the height; beside the plan the row sets it. -->
    <div class="relative aspect-video min-h-0 flex-1 min-[1780px]:aspect-auto">
      <slot />
    </div>
    <p
      :class="planLabelClass"
      class="line-clamp-2 min-[1780px]:line-clamp-none min-[1780px]:truncate"
    >
      <slot name="caption" />
    </p>
  </BaseFrame>
</template>
