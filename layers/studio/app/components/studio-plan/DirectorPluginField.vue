<script setup lang="ts">
import { cn } from '~/utils/index';

import { parseDecimal, snapToGrid } from '../../application/director-plugin-values';
import type { DirectorFormField } from '../../application/director-plugins-view';
import type { DirectorValue } from '../../models/studio.domain';
import { inspectorFocusRingClass } from '../properties-inspector/inspector-control-classes';
import { optionBoxClass } from '../studio-top-bar/studio-option-classes';
import { planCaptionClass } from './studio-plan-classes';
import StudioPlanSelectField from './StudioPlanSelectField.vue';

const props = defineProps<{ field: DirectorFormField }>();
/** One `set` is one step to undo. */
const emit = defineEmits<{ set: [value: DirectorValue]; reset: [] }>();

const { t, locale } = useI18n();
const id = useId();

const format = (value: number) =>
  new Intl.NumberFormat(locale.value, { maximumFractionDigits: 3, useGrouping: false }).format(value);
const withUnit = (value: number) => (props.field.unit ? `${format(value)} ${props.field.unit}` : format(value));

/** The slider while it is dragged: the document changes once, when it is let go. */
const draft = ref<number | null>(null);
watch(
  () => props.field.value,
  () => {
    draft.value = null;
  },
);
const numberValue = computed(() => draft.value ?? (props.field.value as number));
const percent = computed(() => {
  const { min, max } = props.field;
  return min === null || max === null || max <= min ? 0 : ((numberValue.value - min) / (max - min)) * 100;
});

const set = (value: DirectorValue) => {
  if (value !== props.field.value) {
    emit('set', value);
  }
};

const onSlide = (event: Event) => {
  draft.value = Number((event.target as HTMLInputElement).value);
};
const onRelease = (event: Event) => {
  const { min, max, step } = props.field;
  const typed = Number((event.target as HTMLInputElement).value);
  draft.value = null;
  set(snapToGrid(typed, { min: min!, max: max!, step: step! }));
};

/** Writes the typed number, then puts the stored one back in the box, also when nothing changed. */
const onNumber = (event: Event) => {
  const input = event.target as HTMLInputElement;
  const typed = parseDecimal(input.value);
  if (typed !== null) {
    set(Math.min(props.field.max!, Math.max(props.field.min!, typed)));
  }
  input.value = format(props.field.value as number);
};
</script>

<template>
  <div
    class="gap-tiny flex min-w-0 flex-col"
    :data-director-field="field.key"
  >
    <BaseToggleDot
      v-if="field.type === 'toggle'"
      class="justify-between"
      label-typography="inspector"
      :label="field.label"
      :model-value="field.value === true"
      @change="set"
    />
    <StudioPlanSelectField
      v-else-if="field.type === 'select'"
      plain
      :label="field.label"
      :model-value="String(field.value)"
      :choices="field.options"
      @commit="set"
    />
    <template v-else-if="field.type === 'slider'">
      <div class="gap-x-sm flex items-baseline justify-between">
        <label
          :for="id"
          class="text-body-sm text-on-surface min-w-0"
        >
          {{ field.label }}
        </label>
        <output
          :for="id"
          class="text-label text-on-surface font-mono tabular-nums"
        >
          {{ withUnit(numberValue) }}
        </output>
      </div>
      <div class="h-x-sm relative">
        <div
          class="bg-surface-container-high h-tiny pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2"
          aria-hidden="true"
        >
          <span
            class="bg-accent block h-full"
            :style="{ width: `${percent}%` }"
          />
        </div>
        <input
          :id="id"
          type="range"
          class="peer absolute inset-0 w-full cursor-pointer opacity-0"
          :min="field.min!"
          :max="field.max!"
          :step="field.step!"
          :value="numberValue"
          :aria-valuetext="withUnit(numberValue)"
          @input="onSlide"
          @change="onRelease"
        />
        <span
          class="h-x-sm w-x-tiny bg-on-surface peer-focus-visible:ring-accent peer-focus-visible:ring-offset-surface pointer-events-none absolute top-1/2 -translate-y-1/2 peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2"
          :style="{ left: `calc(${percent}% - 1px)` }"
          aria-hidden="true"
        />
      </div>
    </template>
    <div
      v-else
      class="gap-x-sm flex items-center"
    >
      <label
        :for="id"
        class="text-body-sm text-on-surface min-w-0 flex-1"
      >
        {{ field.label }}
      </label>
      <span :class="cn(optionBoxClass, 'focus-within:border-accent w-[12rem] flex-none')">
        <input
          :id="id"
          type="text"
          inputmode="decimal"
          class="min-w-0 flex-1 bg-transparent tabular-nums outline-none"
          :value="format(field.value as number)"
          @change="onNumber"
        />
        <span
          v-if="field.unit"
          class="text-label text-on-surface-dim font-mono"
        >
          {{ field.unit }}
        </span>
      </span>
    </div>
    <p
      v-if="field.description"
      :class="planCaptionClass"
    >
      {{ field.description }}
    </p>
    <button
      v-if="field.canReset"
      type="button"
      :class="
        cn(planCaptionClass, 'hover:text-accent self-start underline underline-offset-2', inspectorFocusRingClass)
      "
      :aria-label="t('studio.plan.panel.director.form.resetLabel', { name: field.label })"
      @click="emit('reset')"
    >
      {{ t('studio.plan.panel.director.form.reset') }}
    </button>
  </div>
</template>
