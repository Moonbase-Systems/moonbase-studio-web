<script setup lang="ts">
import { cn } from '~/utils/index';

import { effectSummary, maskSources } from '../../../application/effect-form';
import {
  addEffect,
  effectMenuGroups,
  removeEffect,
  resetEffect,
  setEffectEnabled,
  setEffectParameter,
} from '../../../application/effect-list';
import { useElementInspectorUpdate } from '../../../composables/useElementInspectorUpdate';
import { useHistoryGesture } from '../../../composables/useHistoryGesture';
import type { BlendMode } from '../../../models/common.domain';
import {
  allowedEffectTypesForElement,
  effectState,
  type ElementEffect,
  type ElementEffectType,
  sortEffectsByPipeline,
} from '../../../models/effects';
import type { SceneId } from '../../../models/ids.domain';
import type { SceneElement } from '../../../models/scene-element.domain';
import { useBridgeConnectionStore } from '../../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../../store/studio-session.store';
import {
  inspectorChevronClass,
  inspectorFieldShellClass,
  inspectorLabelClass,
  inspectorMenuItemClass,
  inspectorToggleClass,
} from '../inspector-control-classes';
import { appearanceGridClass, scrubHandlePressed } from './appearance/appearance-controls';
import EffectParameters from './appearance/EffectParameters.vue';
import EffectRow from './appearance/EffectRow.vue';
import InspectorFloatingMenu from './appearance/InspectorFloatingMenu.vue';

const props = defineProps<{
  sceneId: SceneId;
  element: SceneElement;
}>();

const { t } = useI18n();
const { applyUpdate } = useElementInspectorUpdate();
const gesture = useHistoryGesture();

const BLEND_MODES = ['normal', 'multiply', 'screen', 'add'] as const satisfies readonly BlendMode[];

const opacityPercent = computed(() => Math.round(props.element.appearance.opacity * 100));
const blendMode = computed(() => props.element.appearance.blendMode ?? 'normal');
const blendLabel = computed(() => t(`studio.properties.appearance.blendModes.${blendMode.value}`));
const blendAnchor = ref<HTMLElement | null>(null);

function commitOpacity(raw: string) {
  const percent = Number(raw);
  // A field that loses focus reports its value again: nothing changed, nothing to record.
  if (!Number.isFinite(percent) || percent === opacityPercent.value) {
    return;
  }
  applyUpdate(props.sceneId, props.element.id, { appearance: { opacity: percent / 100 } });
}

function onScrubStart(event: PointerEvent) {
  if (scrubHandlePressed(event)) {
    gesture.begin();
  }
}

function toggleBlendMenu(event: MouseEvent) {
  blendAnchor.value = blendAnchor.value ? null : (event.currentTarget as HTMLElement);
}

function pickBlendMode(mode: BlendMode) {
  if (mode !== blendMode.value) {
    applyUpdate(props.sceneId, props.element.id, { appearance: { blendMode: mode } });
  }
  blendAnchor.value = null;
}

const bridge = useBridgeConnectionStore();
const store = useStudioSessionStore();

const effects = computed(() => sortEffectsByPipeline(props.element.effects));
const takesEffects = computed(() => allowedEffectTypesForElement(props.element.type).length > 0);
const sources = computed(() => maskSources(store.project));
const maskSourceId = computed(() => sources.value[0]?.id);
const menuGroups = computed(() =>
  effectMenuGroups(props.element.type, props.element.effects, maskSourceId.value !== undefined),
);

const expanded = ref(new Set<string>());
const addAnchor = ref<HTMLElement | null>(null);
const rowMenu = ref<{ id: string; anchor: HTMLElement } | null>(null);

function commitEffects(next: ElementEffect[]): boolean {
  return applyUpdate(props.sceneId, props.element.id, { effects: next });
}

function summaryOf(effect: ElementEffect): string {
  if (effect.type === 'mask') {
    return sources.value.find((source) => source.id === effect.parameters.sourceId)?.name ?? '';
  }
  const parts = effectSummary(effect).map((part) =>
    part.short ? `${t(`studio.properties.appearance.short.${part.short}`)} ${part.value}` : part.value,
  );
  if (effect.type === 'color-correction' && parts.length === 0) {
    return t('studio.properties.appearance.unchanged');
  }
  return parts.join(' · ');
}

function setParameter(id: string, key: string, value: string | number | boolean) {
  commitEffects(setEffectParameter(props.element.effects, id, key, value));
}

function toggleExpanded(id: string) {
  if (!expanded.value.delete(id)) {
    expanded.value.add(id);
  }
}

function toggleAddMenu(event: MouseEvent) {
  addAnchor.value = addAnchor.value ? null : (event.currentTarget as HTMLElement);
}

function add(type: ElementEffectType) {
  const id = crypto.randomUUID();
  const next = addEffect(props.element.type, props.element.effects, type, id, maskSourceId.value);
  if (next && commitEffects(next)) {
    expanded.value.add(id);
  }
  addAnchor.value = null;
}

function toggleRowMenu(id: string, anchor: HTMLElement) {
  rowMenu.value = rowMenu.value?.id === id ? null : { id, anchor };
}

function reset() {
  if (rowMenu.value) {
    commitEffects(resetEffect(props.element.effects, rowMenu.value.id));
    rowMenu.value = null;
  }
}

function remove() {
  if (rowMenu.value) {
    commitEffects(removeEffect(props.element.effects, rowMenu.value.id));
    rowMenu.value = null;
  }
}
</script>

<template>
  <div class="flex w-full min-w-0 flex-col">
    <div :class="appearanceGridClass">
      <div
        class="contents"
        role="group"
        :aria-label="t('studio.properties.appearance.opacity')"
        @pointerdown="onScrubStart"
        @pointerup="gesture.end"
        @pointercancel="gesture.end"
        @lostpointercapture="gesture.end"
      >
        <BaseScrubField
          compact
          class="contents"
          :model-value="opacityPercent"
          :label="t('studio.properties.appearance.opacity')"
          suffix="%"
          field-suffix="horizontal"
          :min="0"
          :max="100"
          @change="commitOpacity"
        />
      </div>

      <span :class="inspectorLabelClass">{{ t('studio.properties.appearance.blend') }}</span>
      <button
        type="button"
        :class="cn(inspectorFieldShellClass, 'w-full')"
        :aria-expanded="blendAnchor !== null"
        :aria-label="`${t('studio.properties.appearance.blend')}: ${blendLabel}`"
        @click="toggleBlendMenu"
      >
        <span class="min-w-0 flex-1 truncate text-left">{{ blendLabel }}</span>
        <span :class="cn(inspectorChevronClass, blendAnchor && 'rotate-90')">&gt;</span>
      </button>
    </div>

    <section
      v-if="takesEffects"
      class="border-line mt-md pt-sm gap-xxxx-sm flex w-full min-w-0 flex-col border-t"
      :aria-label="t('studio.properties.appearance.effects')"
    >
      <div class="gap-xxx-sm mb-tiny flex items-center justify-between">
        <span :class="inspectorLabelClass">{{ t('studio.properties.appearance.effects') }}</span>
        <button
          type="button"
          :class="cn(inspectorToggleClass(true), 'gap-xxxx-sm')"
          :aria-expanded="addAnchor !== null"
          @click="toggleAddMenu"
        >
          <Icon
            name="mdi:plus"
            class="size-md"
            aria-hidden="true"
          />
          {{ t('studio.properties.appearance.add') }}
        </button>
      </div>
      <EffectRow
        v-for="effect in effects"
        :key="effect.id"
        :effect="effect"
        :state="effectState(effect, bridge.drawnEffects)"
        :expanded="expanded.has(effect.id)"
        :menu-open="rowMenu?.id === effect.id"
        :summary="summaryOf(effect)"
        @toggle-expanded="toggleExpanded(effect.id)"
        @toggle-enabled="commitEffects(setEffectEnabled(element.effects, effect.id, !effect.enabled))"
        @menu="toggleRowMenu(effect.id, $event)"
      >
        <EffectParameters
          :effect="effect"
          :sources="sources"
          @set="(key, value) => setParameter(effect.id, key, value)"
        />
      </EffectRow>
    </section>

    <InspectorFloatingMenu
      v-if="addAnchor"
      :anchor="addAnchor"
      :width="236"
      :label="t('studio.properties.appearance.add')"
      @close="addAnchor = null"
    >
      <template
        v-for="group in menuGroups"
        :key="group.id"
      >
        <p :class="cn(inspectorLabelClass, 'px-xxx-sm pt-xxx-sm pb-x-tiny')">
          {{ t(`studio.properties.appearance.groups.${group.id}`) }}
        </p>
        <button
          v-for="item in group.items"
          :key="item.type"
          type="button"
          :class="
            cn(
              inspectorMenuItemClass(),
              'gap-xxx-sm justify-between',
              (item.added || item.needsSource) && 'text-on-surface-dim cursor-not-allowed hover:bg-transparent',
              item.needsSource && 'py-tiny h-auto',
            )
          "
          :disabled="item.added || item.needsSource"
          @click="add(item.type)"
        >
          <span>{{ t(`studio.properties.appearance.types.${item.type}`) }}</span>
          <span
            v-if="item.added"
            :class="inspectorLabelClass"
            >{{ t('studio.properties.appearance.added') }}</span
          >
          <span
            v-else-if="item.needsSource"
            class="text-body-x-sm text-right"
            >{{ t(`studio.properties.appearance.${item.type === 'lut' ? 'lutNeedsFile' : 'maskNeedsImage'}`) }}</span
          >
        </button>
      </template>
    </InspectorFloatingMenu>

    <InspectorFloatingMenu
      v-if="rowMenu"
      :anchor="rowMenu.anchor"
      :width="200"
      :label="t('studio.properties.appearance.effects')"
      @close="rowMenu = null"
    >
      <button
        type="button"
        :class="inspectorMenuItemClass()"
        @click="reset"
      >
        {{ t('studio.properties.appearance.reset') }}
      </button>
      <button
        type="button"
        :class="inspectorMenuItemClass()"
        @click="remove"
      >
        {{ t('studio.properties.appearance.remove') }}
      </button>
    </InspectorFloatingMenu>

    <InspectorFloatingMenu
      v-if="blendAnchor"
      :anchor="blendAnchor"
      :label="t('studio.properties.appearance.blend')"
      @close="blendAnchor = null"
    >
      <button
        v-for="mode in BLEND_MODES"
        :key="mode"
        type="button"
        :class="inspectorMenuItemClass(mode === blendMode)"
        :aria-pressed="mode === blendMode"
        @click="pickBlendMode(mode)"
      >
        {{ t(`studio.properties.appearance.blendModes.${mode}`) }}
      </button>
    </InspectorFloatingMenu>
  </div>
</template>
