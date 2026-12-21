<script setup lang="ts">
import { cn } from '~/utils/index';

import { bindingFromEvent, keyBindingParts } from '../../application/shortcut-bindings';
import type { ShortcutKeyBinding } from '../../models/shortcut.domain';
import { inspectorFocusRingClass } from '../properties-inspector/inspector-control-classes';

const props = defineProps<{
  label: string;
  binding?: ShortcutKeyBinding | null;
  /** The keys spelled by the parent, instead of `binding`. */
  keysText?: string;
  /** Inactive for a moment. The button stays focusable, so the focus is not lost. */
  disabled?: boolean;
}>();
const emit = defineEmits<{ capture: [binding: ShortcutKeyBinding | null] }>();

const { t } = useI18n();

const button = ref<HTMLButtonElement | null>(null);
const capturing = ref(false);
/** A captured Space must not click the button again on release. */
let swallowKeyUp = false;

const keys = computed(
  () =>
    props.keysText ??
    (props.binding ? keyBindingParts(props.binding).join('+') : t('studio.options.shortcuts.scenes.none')),
);

function start() {
  if (props.disabled) {
    return;
  }
  capturing.value = true;
  // Not every browser focuses a button on click, and the keys go to the focused element.
  button.value?.focus();
}

function finish(binding: ShortcutKeyBinding | null) {
  capturing.value = false;
  swallowKeyUp = true;
  emit('capture', binding);
}

function onKeyDown(event: KeyboardEvent) {
  swallowKeyUp = false;
  if (!capturing.value) {
    return;
  }
  // Tab leaves the button as usual.
  if (event.code === 'Tab') {
    capturing.value = false;
    return;
  }
  // Also keeps Escape from closing the dialog.
  event.preventDefault();
  event.stopPropagation();
  if (event.repeat) {
    return;
  }
  const bare = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
  if (bare && event.code === 'Escape') {
    capturing.value = false;
    return;
  }
  if (bare && (event.code === 'Backspace' || event.code === 'Delete')) {
    finish(null);
    return;
  }
  const binding = bindingFromEvent(event);
  if (binding) {
    finish(binding);
  }
}

function onKeyUp(event: KeyboardEvent) {
  if (swallowKeyUp) {
    event.preventDefault();
    swallowKeyUp = false;
  }
}
</script>

<template>
  <button
    ref="button"
    type="button"
    :class="
      cn(
        'text-label px-xxx-sm py-tiny min-w-[10rem] shrink-0 border font-mono uppercase',
        'duration-short transition-colors',
        capturing ? 'border-accent text-on-surface' : 'border-line text-on-surface hover:border-on-surface-dim',
        'aria-disabled:cursor-not-allowed',
        inspectorFocusRingClass,
      )
    "
    :aria-disabled="disabled || undefined"
    :aria-label="capturing ? undefined : t('studio.options.shortcuts.scenes.change', { action: label, keys })"
    aria-live="polite"
    @click="start"
    @keydown="onKeyDown"
    @keyup="onKeyUp"
    @blur="capturing = false"
  >
    {{ capturing ? t('studio.options.shortcuts.scenes.press') : keys }}
  </button>
</template>
