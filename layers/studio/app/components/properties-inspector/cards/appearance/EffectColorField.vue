<script setup lang="ts">
import { cn } from '~/utils/index';

import { HEX_COLOR } from '../../../../application/effect-form';
import { useHistoryGesture } from '../../../../composables/useHistoryGesture';
import { inspectorFieldShellClass, inspectorToggleClass } from '../../inspector-control-classes';

const props = defineProps<{
  modelValue: string;
  label: string;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  change: [value: string];
}>();

const { t } = useI18n();
const gesture = useHistoryGesture();

type EyeDropperConstructor = new () => { open: () => Promise<{ sRGBHex: string }> };

const hasEyeDropper = ref(false);
onMounted(() => {
  hasEyeDropper.value = 'EyeDropper' in window;
});

/** A color input takes `#rrggbb` only. */
const swatch = computed(() => (HEX_COLOR.test(props.modelValue) ? props.modelValue : '#000000'));

function commit(value: string) {
  const next = value.toLowerCase();
  if (next !== props.modelValue.toLowerCase()) {
    emit('change', next);
  }
}

/** The system color dialog reports every color under the pointer: one undo step until it closes. */
function onPick(value: string) {
  gesture.begin();
  commit(value);
}

function onText(event: Event) {
  const input = event.target as HTMLInputElement;
  const raw = input.value.trim();
  const value = raw.startsWith('#') ? raw : `#${raw}`;
  if (HEX_COLOR.test(value)) {
    commit(value);
  }
  input.value = HEX_COLOR.test(value) ? value.toUpperCase() : props.modelValue.toUpperCase();
}

async function pickFromScreen() {
  const EyeDropper = (window as unknown as { EyeDropper: EyeDropperConstructor }).EyeDropper;
  try {
    commit((await new EyeDropper().open()).sRGBHex);
  } catch {
    // The operator gave up with Escape.
  }
}
</script>

<template>
  <div class="gap-xxx-sm flex min-w-0">
    <div
      :class="
        cn(
          inspectorFieldShellClass,
          'px-xxxx-sm flex-1',
          disabled && 'text-on-surface-dim hover:border-line cursor-not-allowed border-dashed',
        )
      "
      @change="gesture.end"
      @focusout="gesture.end"
    >
      <BaseInspectorField
        type="color"
        class="!size-sm"
        :model-value="swatch"
        :disabled="disabled"
        :label="label"
        @update:model-value="onPick"
      />
      <input
        type="text"
        class="text-body-sm text-on-surface disabled:text-on-surface-dim w-full min-w-0 border-0 bg-transparent p-0 font-sans uppercase outline-none disabled:cursor-not-allowed"
        :disabled="disabled"
        :value="modelValue.toUpperCase()"
        :aria-label="label"
        spellcheck="false"
        autocomplete="off"
        @change.stop="onText"
        @keydown.enter="($event.target as HTMLInputElement).blur()"
      />
    </div>
    <button
      v-if="hasEyeDropper"
      type="button"
      :class="cn(inspectorToggleClass(false, disabled), 'px-0')"
      :disabled="disabled"
      :aria-label="t('studio.properties.appearance.eyedropper')"
      :title="t('studio.properties.appearance.eyedropper')"
      @click="pickFromScreen"
    >
      <Icon
        name="mdi:eyedropper"
        class="size-md"
        aria-hidden="true"
      />
    </button>
  </div>
</template>
