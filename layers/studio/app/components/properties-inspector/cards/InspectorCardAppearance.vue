<script setup lang="ts">
import { cn } from '~/utils/index';

import { useElementInspectorUpdate } from '../../../composables/useElementInspectorUpdate';
import { useHistoryGesture } from '../../../composables/useHistoryGesture';
import type { BlendMode } from '../../../models/common.domain';
import type { SceneId } from '../../../models/ids.domain';
import type { SceneElement } from '../../../models/scene-element.domain';
import {
  inspectorChevronClass,
  inspectorFieldShellClass,
  inspectorLabelClass,
  inspectorMenuItemClass,
} from '../inspector-control-classes';
import { appearanceGridClass, scrubHandlePressed } from './appearance/appearance-controls';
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
