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
import {
  appearanceGridClass,
  commaAsDecimalPoint,
  type LutFileChoice,
  scrubHandlePressed,
} from './appearance-controls';
import EffectColorField from './EffectColorField.vue';
import InspectorFloatingMenu from './InspectorFloatingMenu.vue';

const props = defineProps<{
  effect: ElementEffect;
  /** The pictures a mask can take. */
  sources: readonly ImageSource[];
  /** The LUT files of the project. */
  lutFiles: readonly LutFileChoice[];
  /** The i18n key of what was wrong with the last file picked for this effect. */
  fileError?: string;
  /** The layer is locked. */
  disabled?: boolean;
}>();

const emit = defineEmits<{
  set: [key: string, value: string | number | boolean];
  /** The operator wants a new file from the disk. */
  'load-file': [];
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

const lutFile = computed(() => props.lutFiles.find((file) => file.id === value('assetId')));
const fileName = computed(() =>
  lutFile.value && !lutFile.value.missing ? lutFile.value.name : t('studio.properties.appearance.lut.missing'),
);
const fileMenu = ref<HTMLElement | null>(null);

function toggleFileMenu(event: MouseEvent) {
  fileMenu.value = fileMenu.value ? null : (event.currentTarget as HTMLElement);
}

function pickFile(id: string) {
  choose('assetId', value('assetId'), id);
  fileMenu.value = null;
}

watch(
  () => props.disabled,
  (isDisabled) => {
    if (isDisabled) {
      sourceMenu.value = null;
      fileMenu.value = null;
    }
  },
);

function loadFile() {
  fileMenu.value = null;
  emit('load-file');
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
          :disabled="disabled"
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
          :disabled="disabled"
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
            :class="inspectorToggleClass(choiceValue(field) === option, disabled)"
            :disabled="disabled"
            :aria-pressed="choiceValue(field) === option"
            @click="choose(field.key, choiceValue(field), option)"
          >
            {{ t(`studio.properties.appearance.choices.${option}`) }}
          </button>
        </div>

        <button
          v-else-if="field.kind === 'boolean'"
          type="button"
          :class="cn(inspectorToggleClass(value(field.key) === true, disabled), 'justify-self-start')"
          :disabled="disabled"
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
          :disabled="disabled"
          :aria-label="`${t(`studio.properties.appearance.params.${field.label}`)}: ${sourceName}`"
          @click="toggleSourceMenu(field.key, $event)"
        >
          <span class="min-w-0 flex-1 truncate text-left">{{ sourceName }}</span>
          <span :class="cn(inspectorChevronClass, sourceMenu && 'rotate-90')">&gt;</span>
        </button>

        <button
          v-else-if="field.kind === 'asset'"
          type="button"
          :class="cn(inspectorFieldShellClass, 'w-full')"
          :aria-expanded="fileMenu !== null"
          :disabled="disabled"
          :aria-label="`${t(`studio.properties.appearance.params.${field.label}`)}: ${fileName}`"
          :title="fileName"
          @click="toggleFileMenu"
        >
          <span
            class="min-w-0 flex-1 truncate text-left"
            :class="(!lutFile || lutFile.missing) && 'text-warning'"
            >{{ fileName }}</span
          >
          <span :class="cn(inspectorChevronClass, fileMenu && 'rotate-90')">&gt;</span>
        </button>
      </template>
    </template>
  </div>

  <p
    v-if="fileError"
    class="text-body-sm text-error mt-xxx-sm font-sans"
    role="alert"
  >
    {{ t(fileError) }}
  </p>

  <InspectorFloatingMenu
    v-if="fileMenu"
    :anchor="fileMenu"
    :label="t('studio.properties.appearance.params.lutFile')"
    @close="fileMenu = null"
  >
    <button
      v-for="file in lutFiles"
      :key="file.id"
      type="button"
      :class="cn(inspectorMenuItemClass(file.id === value('assetId')), 'gap-xxx-sm justify-between')"
      :aria-pressed="file.id === value('assetId')"
      :title="file.name"
      @click="pickFile(file.id)"
    >
      <span class="truncate">{{ file.name }}</span>
      <span
        v-if="file.missing"
        class="text-label text-warning shrink-0 font-mono uppercase"
        >{{ t('studio.properties.appearance.lut.missing') }}</span
      >
    </button>
    <button
      type="button"
      :class="inspectorMenuItemClass()"
      @click="loadFile"
    >
      {{ t('studio.properties.appearance.lut.load') }}
    </button>
  </InspectorFloatingMenu>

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
