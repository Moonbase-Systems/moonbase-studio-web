<script setup lang="ts">
import { cn } from '~/utils/index';

import {
  STUDIO_PLAN_GIZMO,
  studioPlanGizmoAxes,
  type StudioPlanGizmoAxis,
  type StudioPlanRotation,
} from '../../application/studio-plan-gizmo';
import type { StudioPlanProjection } from '../../application/studio-plan-layout';
import { inspectorFocusRingClass } from '../properties-inspector/inspector-control-classes';

// The contract for part K5: the current view and the rotation of its camera in, a changed view or a reset out.
const props = defineProps<{ view: StudioPlanProjection; rotation: StudioPlanRotation }>();
defineEmits<{ 'update:view': [view: StudioPlanProjection]; reset: [] }>();
const { t } = useI18n();

const axes = computed(() => studioPlanGizmoAxes(props.rotation));
const yAxis = computed(() => axes.value.find((axis) => axis.id === 'y'));
const centre = STUDIO_PLAN_GIZMO.sizePx / 2;
const half = STUDIO_PLAN_GIZMO.endPx / 2;
const toPercent = (px: number) => `${(px / STUDIO_PLAN_GIZMO.sizePx) * 100}%`;

/** The gizmo is 72 px, as in the mock-up. No size token is that large (like planLiveHeightClass). */
const navigatorSizeClass = 'size-[7.2rem]';
const navigatorWidthClass = 'w-[7.2rem]';
/** Colour of an axis end: the Y axis is the chosen one in the top view; an axis behind is dim. */
const endClass = (axis: StudioPlanGizmoAxis) => {
  if (axis.id === 'y' && props.view === 'top') {
    return 'text-accent';
  }
  return axis.facing === 'away' ? 'text-on-surface-dim' : 'text-on-surface';
};
</script>

<template>
  <div
    data-studio-plan-navigator
    role="group"
    :aria-label="t('studio.plan.navigator.label', { view: t(`studio.plan.navigator.view.${view}`) })"
    class="gap-tiny flex flex-col"
  >
    <div :class="['relative', navigatorSizeClass]">
      <!-- 1. The whole square: back to perspective. -->
      <button
        type="button"
        :class="
          cn(
            'border-line bg-surface duration-short hover:border-accent absolute inset-0 border transition-colors',
            inspectorFocusRingClass,
          )
        "
        :aria-pressed="view === 'perspective'"
        :aria-label="t('studio.plan.navigator.toPerspective')"
        :title="t('studio.plan.navigator.toPerspective')"
        @click="$emit('update:view', 'perspective')"
      />
      <!-- 2. The axes, the farthest first. Pointer events pass through to the buttons. -->
      <svg
        aria-hidden="true"
        :viewBox="`0 0 ${STUDIO_PLAN_GIZMO.sizePx} ${STUDIO_PLAN_GIZMO.sizePx}`"
        class="pointer-events-none absolute inset-0 size-full"
        fill="none"
      >
        <g
          v-for="axis in axes"
          :key="axis.id"
          :class="endClass(axis)"
        >
          <line
            :x1="centre"
            :y1="centre"
            :x2="axis.end.x"
            :y2="axis.end.y"
            class="stroke-on-surface-dim"
            stroke-width="1"
            vector-effect="non-scaling-stroke"
          />
          <rect
            :x="axis.end.x - half"
            :y="axis.end.y - half"
            :width="STUDIO_PLAN_GIZMO.endPx"
            :height="STUDIO_PLAN_GIZMO.endPx"
            class="fill-surface stroke-current"
            stroke-width="1"
            vector-effect="non-scaling-stroke"
            shape-rendering="crispEdges"
          />
          <text
            :x="axis.end.x"
            :y="axis.end.y"
            text-anchor="middle"
            dominant-baseline="central"
            class="text-label fill-current font-mono uppercase"
          >
            {{ t(`studio.plan.navigator.axis.${axis.id}`) }}
          </text>
        </g>
      </svg>
      <!-- 3. The end of the Y axis: the top view. A 24 px target over the 16 px square. -->
      <button
        v-if="yAxis"
        type="button"
        :class="
          cn(
            'size-xx-lg duration-short hover:border-accent absolute -translate-x-1/2 -translate-y-1/2 border border-transparent bg-transparent transition-colors',
            inspectorFocusRingClass,
          )
        "
        :style="{ left: toPercent(yAxis.end.x), top: toPercent(yAxis.end.y) }"
        :aria-pressed="view === 'top'"
        :aria-label="t('studio.plan.navigator.toTop')"
        :title="t('studio.plan.navigator.toTop')"
        @click="$emit('update:view', 'top')"
      />
    </div>
    <button
      type="button"
      :class="
        cn(
          'h-control gap-tiny border-line bg-surface text-on-surface text-label duration-short hover:border-accent hover:text-accent flex items-center justify-center border font-mono uppercase transition-colors',
          navigatorWidthClass,
          inspectorFocusRingClass,
        )
      "
      :aria-label="t('studio.plan.navigator.resetLabel')"
      :title="t('studio.plan.navigator.resetHint')"
      @click="$emit('reset')"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        class="size-md"
        fill="none"
        stroke="currentColor"
        stroke-width="1"
        vector-effect="non-scaling-stroke"
      >
        <path d="M1 5V1h4M11 1h4v4M15 11v4h-4M5 15H1v-4" />
        <rect
          x="6"
          y="6"
          width="4"
          height="4"
        />
      </svg>
      <span>{{ t('studio.plan.navigator.reset') }}</span>
    </button>
  </div>
</template>
