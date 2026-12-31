<script setup lang="ts">
import { cn } from '~/utils/index';

import { inspectorFocusRingClass } from '../../../../studio/app/components/properties-inspector/inspector-control-classes';

/** A setting that is on or off. It shows what the device has, so a refused change does not move it. */
defineProps<{ label: string; caption?: string; on: boolean; disabled?: boolean }>();
const emit = defineEmits<{ change: [on: boolean] }>();
const id = useId();
</script>

<template>
  <div class="border-line gap-x-sm py-x-sm flex items-center justify-between border-b">
    <div class="min-w-0">
      <p
        :id="id"
        class="text-body-md text-on-surface"
      >
        {{ label }}
      </p>
      <p
        v-if="caption"
        class="text-body-x-sm text-on-surface-dim"
      >
        {{ caption }}
      </p>
    </div>
    <button
      type="button"
      role="switch"
      :aria-checked="on"
      :aria-labelledby="id"
      :disabled="disabled"
      :class="
        cn(
          'h-xx-lg w-xx-huge p-tiny duration-short flex shrink-0 items-center border transition-colors disabled:cursor-not-allowed disabled:border-dashed',
          inspectorFocusRingClass,
          on ? 'border-accent justify-end' : 'border-on-surface-dim justify-start',
        )
      "
      @click="emit('change', !on)"
    >
      <span
        class="aspect-square h-full"
        :class="on ? 'bg-accent' : 'bg-on-surface-dim'"
      />
    </button>
  </div>
</template>
