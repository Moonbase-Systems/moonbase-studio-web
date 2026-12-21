<script setup lang="ts">
import { parsePlanProjection, parsePlanSwitch, STUDIO_PLAN_STORAGE } from '../../application/studio-plan-layout';
import { useStoredChoice } from '../../composables/useStoredChoice';
import { DEFAULT_STUDIO_ROOM } from '../../models/studio.domain';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { planLabelClass } from './studio-plan-classes';
import StudioDirectorPanel from './StudioDirectorPanel.vue';
import StudioPlanCanvas from './StudioPlanCanvas.vue';
import StudioPlanViewControls from './StudioPlanViewControls.vue';

const { t, locale } = useI18n();
const store = useStudioSessionStore();

const view = useStoredChoice(STUDIO_PLAN_STORAGE.view, parsePlanProjection);
const grid = useStoredChoice(STUDIO_PLAN_STORAGE.grid, parsePlanSwitch);
const cones = useStoredChoice(STUDIO_PLAN_STORAGE.cones, parsePlanSwitch);
const showGrid = computed({
  get: () => grid.value === 'on',
  set: (on: boolean) => {
    grid.value = on ? 'on' : 'off';
  },
});
const showCones = computed({
  get: () => cones.value === 'on',
  set: (on: boolean) => {
    cones.value = on ? 'on' : 'off';
  },
});

const meters = computed(
  () => new Intl.NumberFormat(locale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
);
const room = computed(() => store.studio?.room ?? DEFAULT_STUDIO_ROOM);
const roomLabel = computed(() =>
  t('studio.plan.room', { width: meters.value.format(room.value.width), depth: meters.value.format(room.value.depth) }),
);
</script>

<template>
  <section class="px-md py-md gap-md flex min-h-0 min-w-0 flex-col">
    <div class="gap-xxx-sm flex items-center justify-between">
      <span :class="planLabelClass">{{ roomLabel }}</span>
    </div>
    <BaseFrame
      active
      corners="all"
      class="min-h-0 flex-1"
      data-studio-plan-stage
    >
      <StudioPlanCanvas
        v-model:view="view"
        :show-grid="showGrid"
        :show-cones="showCones"
      />
      <StudioPlanViewControls
        v-model:view="view"
        v-model:show-grid="showGrid"
        v-model:show-cones="showCones"
        class="left-x-sm top-x-sm absolute"
      />
    </BaseFrame>
    <StudioDirectorPanel />
  </section>
</template>
