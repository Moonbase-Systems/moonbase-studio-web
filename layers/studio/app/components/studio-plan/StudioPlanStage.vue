<script setup lang="ts">
/**
 * The middle column of the Studio view. Places of the other parts (plan: plans-stage11/plan-K1-opus.md §3):
 * StudioBroadcastStrip, StudioMonitors, StudioDirectorLog (K4); StudioDirectorDeck, StudioDirectorDeckBar (K2);
 * StudioPlanNavigator inside StudioPlanCanvas (K5).
 */
import {
  parsePlanProjection,
  parsePlanSwitch,
  parseStudioLayout,
  STUDIO_PLAN_STORAGE,
} from '../../application/studio-plan-layout';
import { useStoredChoice } from '../../composables/useStoredChoice';
import { DEFAULT_STUDIO_ROOM } from '../../models/studio.domain';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { planChoiceClass, planLabelClass, planLiveHeightClass, shortLiveScreenQuery } from './studio-plan-classes';
import StudioBroadcastStrip from './StudioBroadcastStrip.vue';
import StudioDirectorDeck from './StudioDirectorDeck.vue';
import StudioDirectorDeckBar from './StudioDirectorDeckBar.vue';
import StudioMonitors from './StudioMonitors.vue';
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

const layout = useStoredChoice(STUDIO_PLAN_STORAGE.layout, parseStudioLayout);
/** True on a short window: the plan is hidden in the "Live" layout (CSS), so the button of the plan layout says where it is. */
const shortScreen = useMediaQuery(shortLiveScreenQuery);
const liveButton = ref<HTMLButtonElement | null>(null);

/** "Show the desk" in the collapsed bar: the bar disappears with the layout, so focus goes to "Live". */
async function expandDeck() {
  layout.value = 'live';
  await nextTick();
  liveButton.value?.focus();
}

const meters = computed(
  () => new Intl.NumberFormat(locale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
);
const room = computed(() => store.studio?.room ?? DEFAULT_STUDIO_ROOM);
const roomLabel = computed(() =>
  t('studio.plan.room', { width: meters.value.format(room.value.width), depth: meters.value.format(room.value.depth) }),
);
</script>

<template>
  <section
    class="px-md py-md gap-md flex min-h-0 min-w-0 flex-col overflow-y-auto"
    :data-studio-layout="layout"
  >
    <div class="gap-x-xx-lg gap-y-xxx-sm flex flex-wrap items-center">
      <StudioBroadcastStrip class="w-full min-w-0 grow min-[1780px]:w-auto" />
      <span :class="planLabelClass">{{ roomLabel }}</span>
      <div
        role="group"
        :aria-label="t('studio.plan.layout.group')"
        class="gap-xxx-sm flex"
      >
        <button
          ref="liveButton"
          type="button"
          :class="planChoiceClass(layout === 'live')"
          :aria-pressed="layout === 'live'"
          @click="layout = 'live'"
        >
          {{ t('studio.plan.layout.live') }}
        </button>
        <button
          type="button"
          :class="planChoiceClass(layout === 'plan')"
          :aria-pressed="layout === 'plan'"
          :title="layout === 'live' && shortScreen ? t('studio.plan.layout.planHidden') : undefined"
          @click="layout = 'plan'"
        >
          {{ t('studio.plan.layout.plan') }}
        </button>
      </div>
    </div>

    <!-- One element in both layouts: the plan keeps its WebGL context when the layout changes. -->
    <div :class="layout === 'live' ? 'gap-md flex flex-wrap items-start' : 'flex min-h-0 flex-1 flex-col'">
      <BaseFrame
        active
        corners="all"
        data-studio-plan-stage
        :class="
          layout === 'live'
            ? [planLiveHeightClass, 'min-w-0 grow basis-[42rem] max-[1779px]:[@media(max-height:919px)]:hidden']
            : 'min-h-[30rem] flex-1'
        "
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
          class="left-x-sm top-x-sm absolute max-w-[calc(100%-11rem)]"
        />
      </BaseFrame>
      <StudioMonitors
        v-if="layout === 'live'"
        :class="['min-w-0 grow basis-[61.6rem] min-[1780px]:h-[30rem]']"
      />
    </div>

    <StudioDirectorDeck v-if="layout === 'live'" />
    <StudioDirectorDeckBar
      v-else
      @expand="expandDeck"
    />
  </section>
</template>
