<script setup lang="ts">
import { cn } from '~/utils/index';

import type { StudioPlanProjection } from '../../application/studio-plan-layout';
import { inspectorFocusRingClass } from '../properties-inspector/inspector-control-classes';

// The contract for part K5: the current view in, a changed view out.
defineProps<{ view: StudioPlanProjection }>();
defineEmits<{ 'update:view': [view: StudioPlanProjection]; reset: [] }>();
const { t } = useI18n();

/** As wide as the gizmo (72 px, as in the mock-up). No size token is that large (like planLiveHeightClass). */
const navigatorWidthClass = 'w-[7.2rem]';
</script>

<template>
  <div
    data-studio-plan-navigator
    class="gap-tiny flex flex-col"
  >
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
