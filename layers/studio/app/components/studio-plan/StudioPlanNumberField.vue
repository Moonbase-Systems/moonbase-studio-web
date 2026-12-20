<script setup lang="ts">
import { planLabelClass } from './studio-plan-classes';

const props = withDefaults(
  defineProps<{
    label: string;
    modelValue: number;
    suffix?: string;
    step?: number;
    min?: number;
    max?: number;
  }>(),
  { suffix: undefined, step: 0.1, min: undefined, max: undefined },
);

const emit = defineEmits<{ commit: [value: number] }>();

/** `BaseScrubField` reports text. A value that is not a number changes nothing. */
const onChange = (raw: string) => {
  const value = Number(raw);
  if (Number.isFinite(value) && value !== props.modelValue) {
    emit('commit', value);
  }
};
</script>

<template>
  <label class="gap-xxx-sm flex min-w-0 flex-col">
    <span :class="planLabelClass">{{ label }}</span>
    <BaseScrubField
      compact
      label=" "
      :model-value="modelValue"
      :suffix="suffix"
      field-suffix="horizontal"
      field-class="w-full"
      :step="step"
      :min="min"
      :max="max"
      @change="onChange"
    />
  </label>
</template>
