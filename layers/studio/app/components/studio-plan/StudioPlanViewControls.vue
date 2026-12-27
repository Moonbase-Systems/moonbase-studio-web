<script setup lang="ts">
import type { StudioPlanProjection } from '../../application/studio-plan-layout';
import { planChoiceClass, planSwitchClass } from './studio-plan-classes';

const { t } = useI18n();

const view = defineModel<StudioPlanProjection>('view', { required: true });
const showGrid = defineModel<boolean>('showGrid', { required: true });
const showCones = defineModel<boolean>('showCones', { required: true });
</script>

<template>
  <div
    class="gap-xxx-sm flex flex-wrap"
    data-plan-overlay
  >
    <div
      role="group"
      :aria-label="t('studio.plan.view.group')"
      class="gap-xxx-sm flex"
    >
      <button
        type="button"
        :class="[planChoiceClass(view === 'perspective'), 'bg-surface']"
        :aria-pressed="view === 'perspective'"
        @click="view = 'perspective'"
      >
        {{ t('studio.plan.view.perspective') }}
      </button>
      <button
        type="button"
        :class="[planChoiceClass(view === 'top'), 'bg-surface']"
        :aria-pressed="view === 'top'"
        @click="view = 'top'"
      >
        {{ t('studio.plan.view.top') }}
      </button>
    </div>
    <button
      type="button"
      :class="[planSwitchClass(showGrid), 'bg-surface']"
      :aria-pressed="showGrid"
      @click="showGrid = !showGrid"
    >
      {{ t('studio.plan.view.grid') }}
    </button>
    <button
      type="button"
      :class="[planSwitchClass(showCones), 'bg-surface']"
      :aria-pressed="showCones"
      @click="showCones = !showCones"
    >
      {{ t('studio.plan.view.cones') }}
    </button>
  </div>
</template>
