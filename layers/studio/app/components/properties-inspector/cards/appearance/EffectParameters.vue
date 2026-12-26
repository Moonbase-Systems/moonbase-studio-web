<script setup lang="ts">
import { cn } from '~/utils/index';

import {
  type EffectField,
  type EffectNumberField,
  effectParameter,
  toShownValue,
  toStoredValue,
  visibleEffectFields,
} from '../../../../application/effect-form';
import { useHistoryGesture } from '../../../../composables/useHistoryGesture';
import type { ElementEffect } from '../../../../models/effects';
import type { ImageSource } from '../../../../models/source.domain';
import {
  inspectorChevronClass,
  inspectorFieldShellClass,
  inspectorLabelClass,
  inspectorMenuItemClass,
  inspectorToggleClass,
} from '../../inspector-control-classes';
import { appearanceGridClass, commaAsDecimalPoint, scrubHandlePressed } from './appearance-controls';
import EffectColorField from './EffectColorField.vue';
import InspectorFloatingMenu from './InspectorFloatingMenu.vue';

const props = defineProps<{
  effect: ElementEffect;
  /** The pictures a mask can take. */
  sources: readonly ImageSource[];
}>();

const emit = defineEmits<{
  set: [key: string, value: string | number | boolean];
}>();

const { t } = useI18n();
const gesture = useHistoryGesture();

const fields = computed(() => visibleEffectFields(props.effect));
const value = (key: string) => effectParameter(props.effect, key);

function shown(field: EffectNumberField) {
  return toShownValue(field, value(field.key) as number);
}

function commitNumber(field: EffectNumberField, raw: string) {
  const next = Number(raw);
  // A field that loses focus reports its value again: nothing changed, nothing to record.
  if (Number.isFinite(next) && next !== shown(field)) {
    emit('set', field.key, toStoredValue(field, next));
  }
}

function onScrubStart(event: PointerEvent) {
  if (scrubHandlePressed(event)) {
    gesture.begin();
  }
}

function choiceValue(field: EffectField & { kind: 'choice' }) {
  return value(field.key) ?? field.fallback;
}

function choose(key: string, current: unknown, next: string) {
  if (next !== current) {
    emit('set', key, next);
  }
}

const sourceName = computed(
  () =>
    props.sources.find((source) => source.id === value('sourceId'))?.name ??
    t('studio.properties.appearance.maskImageMissing'),
);
const sourceMenu = ref<{ key: string; anchor: HTMLElement } | null>(null);

function toggleSourceMenu(key: string, event: MouseEvent) {
  sourceMenu.value = sourceMenu.value ? null : { key, anchor: event.currentTarget as HTMLElement };
}

function pickSource(id: string) {
  if (sourceMenu.value) {
    choose(sourceMenu.value.key, value(sourceMenu.value.key), id);
    sourceMenu.value = null;
  }
}
</script>

<template>
  <div :class="appearanceGridClass">
    <template
      v-for="field in fields"
      :key="field.key"
    >
      <div
        v-if="field.kind === 'number'"
        class="contents"
        role="group"
        :aria-label="t(`studio.properties.appearance.params.${field.label}`)"
        @beforeinput="commaAsDecimalPoint"
        @pointerdown="onScrubStart"
        @pointerup="gesture.end"
        @pointercancel="gesture.end"
        @lostpointercapture="gesture.end"
      >
        <BaseScrubField
          compact
          class="contents"
          :model-value="shown(field)"
          :label="t(`studio.properties.appearance.params.${field.label}`)"
          :suffix="field.unit || undefined"
          field-suffix="horizontal"
          :min="field.min"
          :max="field.max"
          :step="field.step"
          @change="commitNumber(field, $event)"
        />
      </div>

      <template v-else>
        <span :class="inspectorLabelClass">{{ t(`studio.properties.appearance.params.${field.label}`) }}</span>

        <EffectColorField
          v-if="field.kind === 'color'"
          :model-value="String(value(field.key))"
          :label="t(`studio.properties.appearance.params.${field.label}`)"
          @change="emit('set', field.key, $event)"
        />

        <div
          v-else-if="field.kind === 'choice'"
          class="gap-xxx-sm grid grid-cols-2"
          role="group"
          :aria-label="t(`studio.properties.appearance.params.${field.label}`)"
        >
          <button
            v-for="option in field.options"
            :key="option"
            type="button"
            :class="inspectorToggleClass(choiceValue(field) === option)"
            :aria-pressed="choiceValue(field) === option"
            @click="choose(field.key, choiceValue(field), option)"
          >
            {{ t(`studio.properties.appearance.choices.${option}`) }}
          </button>
        </div>

        <button
          v-else-if="field.kind === 'boolean'"
          type="button"
          :class="cn(inspectorToggleClass(value(field.key) === true), 'justify-self-start')"
          :aria-pressed="value(field.key) === true"
          :aria-label="t(`studio.properties.appearance.params.${field.label}`)"
          @click="emit('set', field.key, value(field.key) !== true)"
        >
          {{ t(value(field.key) === true ? 'studio.properties.appearance.on' : 'studio.properties.appearance.off') }}
        </button>

        <button
          v-else-if="field.kind === 'source'"
          type="button"
          :class="cn(inspectorFieldShellClass, 'w-full')"
          :aria-expanded="sourceMenu !== null"
          :aria-label="`${t(`studio.properties.appearance.params.${field.label}`)}: ${sourceName}`"
          @click="toggleSourceMenu(field.key, $event)"
        >
          <span class="min-w-0 flex-1 truncate text-left">{{ sourceName }}</span>
          <span :class="cn(inspectorChevronClass, sourceMenu && 'rotate-90')">&gt;</span>
        </button>

        <!-- The file picker of a LUT is not built yet. -->
        <span
          v-else
          :class="inspectorLabelClass"
          >—</span
        >
      </template>
    </template>
  </div>

  <InspectorFloatingMenu
    v-if="sourceMenu"
    :anchor="sourceMenu.anchor"
    :label="t('studio.properties.appearance.params.maskImage')"
    @close="sourceMenu = null"
  >
    <button
      v-for="source in sources"
      :key="source.id"
      type="button"
      :class="inspectorMenuItemClass(source.id === value('sourceId'))"
      :aria-pressed="source.id === value('sourceId')"
      @click="pickSource(source.id)"
    >
      <span class="truncate">{{ source.name }}</span>
    </button>
    <p
      v-if="sources.length === 0"
      :class="cn(inspectorLabelClass, 'px-xxx-sm py-xxx-sm')"
    >
      {{ t('studio.properties.noImages') }}
    </p>
  </InspectorFloatingMenu>
</template>
