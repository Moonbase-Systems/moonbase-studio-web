<script setup lang="ts" generic="Value extends string">
import { planSegmentClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';

/** A setting with a few named values, all in sight. A click on the chosen one counts too. */
defineProps<{
  label: string;
  caption?: string;
  value: Value;
  choices: readonly { value: Value; label: string }[];
  disabled?: boolean;
}>();
const emit = defineEmits<{ choose: [value: Value] }>();
const id = useId();
</script>

<template>
  <div class="border-line gap-xxx-sm py-x-sm flex flex-col border-b">
    <div class="gap-x-sm flex flex-wrap items-baseline">
      <span
        :id="id"
        class="text-body-md text-on-surface"
      >
        {{ label }}
      </span>
      <span
        v-if="caption"
        class="text-body-x-sm text-on-surface-dim"
      >
        {{ caption }}
      </span>
    </div>
    <div class="gap-x-sm flex flex-wrap items-center">
      <div
        class="gap-tiny flex flex-wrap"
        role="group"
        :aria-labelledby="id"
      >
        <button
          v-for="choice in choices"
          :key="choice.value"
          type="button"
          class="whitespace-nowrap"
          :class="planSegmentClass(choice.value === value)"
          :aria-pressed="choice.value === value"
          :disabled="disabled"
          :data-commander-choice="choice.value"
          @click="emit('choose', choice.value)"
        >
          {{ choice.label }}
        </button>
      </div>
      <slot />
    </div>
  </div>
</template>
