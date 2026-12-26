<script setup lang="ts">
import type { StudioOptionSelectChoice } from '../studio-top-bar/studio-option-catalog';
import StudioOptionSelect from '../studio-top-bar/StudioOptionSelect.vue';
import { planLabelClass } from './studio-plan-classes';

/** `plain` writes the label like the other fields of a plugin form, not like an inspector caption. */
defineProps<{ label: string; modelValue: string; choices: StudioOptionSelectChoice[]; plain?: boolean }>();
const emit = defineEmits<{ commit: [value: string] }>();

const id = useId();
</script>

<template>
  <div class="gap-xxx-sm flex flex-col">
    <label
      :for="id"
      :class="plain ? 'text-body-sm text-on-surface' : planLabelClass"
    >
      {{ label }}
    </label>
    <StudioOptionSelect
      :id="id"
      :model-value="modelValue"
      :choices="choices"
      @update:model-value="emit('commit', $event)"
    />
  </div>
</template>
