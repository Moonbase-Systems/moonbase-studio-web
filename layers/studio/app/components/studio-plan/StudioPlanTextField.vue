<script setup lang="ts">
import { optionBoxClass } from '../studio-top-bar/studio-option-classes';
import { planLabelClass } from './studio-plan-classes';

const props = defineProps<{ label: string; modelValue: string }>();
const emit = defineEmits<{ commit: [value: string] }>();

const id = useId();

/** Saves on change, not on each key: every change validates the whole project. */
function onChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const value = input.value.trim();
  if (value === '' || value === props.modelValue) {
    input.value = props.modelValue;
    return;
  }
  emit('commit', value);
}
</script>

<template>
  <div class="gap-xxx-sm flex flex-col">
    <label
      :for="id"
      :class="planLabelClass"
    >
      {{ label }}
    </label>
    <input
      :id="id"
      type="text"
      maxlength="128"
      autocomplete="off"
      :class="optionBoxClass"
      :value="modelValue"
      @change="onChange"
    />
  </div>
</template>
