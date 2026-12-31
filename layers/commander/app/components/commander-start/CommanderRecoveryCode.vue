<script setup lang="ts">
import { cn } from '~/utils/index';

import { inspectorFocusRingClass } from '../../../../studio/app/components/properties-inspector/inspector-control-classes';
import { editRecoveryCode, recoveryCodeRest } from '../../application/commander-recovery-code';

/** The field for the recovery code. Its dash stands in its place from the start, and nobody has to type it. */
defineProps<{ id: string; describedBy?: string }>();
const code = defineModel<string>({ required: true });
const rest = computed(() => recoveryCodeRest(code.value));

function edit(event: Event) {
  const input = event.target as HTMLInputElement;
  const forward = (event as InputEvent).inputType === 'deleteContentForward';
  const next = editRecoveryCode(code.value, input.value, input.selectionStart ?? input.value.length, forward);
  // Also when the code stays the same: a letter has to go from the field.
  input.value = next.text;
  input.setSelectionRange(next.caret, next.caret);
  code.value = next.text;
}
</script>

<template>
  <div class="bg-surface text-body-sm relative font-mono">
    <span
      class="px-x-sm pointer-events-none absolute inset-0 flex items-center whitespace-pre border border-transparent"
      aria-hidden="true"
      data-commander-code-rest
    >
      <span class="invisible">{{ code }}</span>
      <span class="text-on-surface-dim">{{ rest }}</span>
    </span>
    <input
      :id="id"
      :value="code"
      :aria-describedby="describedBy"
      :class="
        cn(
          'border-line text-on-surface h-control px-x-sm relative w-full border bg-transparent',
          inspectorFocusRingClass,
        )
      "
      type="text"
      inputmode="numeric"
      autocomplete="off"
      spellcheck="false"
      data-commander-code
      @input="edit"
    />
  </div>
</template>
