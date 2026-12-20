<script setup lang="ts">
import { DEFAULT_STUDIO_ROOM } from '../../models/studio.domain';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { planLabelClass } from './studio-plan-classes';
import StudioDirectorPanel from './StudioDirectorPanel.vue';
import StudioPlanCanvas from './StudioPlanCanvas.vue';

const { t, locale } = useI18n();
const store = useStudioSessionStore();

const KEY_VIEW = 'moonbase.studioPlan.view';
const KEY_GRID = 'moonbase.studioPlan.grid';
const KEY_CONES = 'moonbase.studioPlan.cones';

const view = ref<'perspective' | 'top'>('perspective');
const showGrid = ref(true);
const showCones = ref(true);

onMounted(() => {
  try {
    view.value = localStorage.getItem(KEY_VIEW) === 'top' ? 'top' : 'perspective';
    showGrid.value = localStorage.getItem(KEY_GRID) !== 'off';
    showCones.value = localStorage.getItem(KEY_CONES) !== 'off';
  } catch {
    // A private window keeps the choice only for this page.
  }
});

const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // A private window keeps the choice only for this page.
  }
};
watch(view, (value) => remember(KEY_VIEW, value));
watch(showGrid, (value) => remember(KEY_GRID, value ? 'on' : 'off'));
watch(showCones, (value) => remember(KEY_CONES, value ? 'on' : 'off'));

const meters = computed(
  () => new Intl.NumberFormat(locale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
);
const room = computed(() => store.studio?.room ?? DEFAULT_STUDIO_ROOM);
const roomLabel = computed(() =>
  t('studio.plan.room', { width: meters.value.format(room.value.width), depth: meters.value.format(room.value.depth) }),
);

const baseClass =
  'font-mono text-label uppercase h-control px-x-sm border transition-colors duration-short focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';
/** The accent marks the chosen view. A layer switch that is on reads white. */
const viewClass = (active: boolean) =>
  `${baseClass} ${active ? 'border-accent text-accent' : 'border-line text-on-surface-dim hover:text-accent'}`;
const switchClass = (active: boolean) =>
  `${baseClass} border-line ${active ? 'text-on-surface' : 'text-on-surface-dim'} hover:text-accent`;
</script>

<template>
  <section class="px-md py-md gap-md flex min-h-0 min-w-0 flex-col">
    <div class="gap-xxx-sm flex items-center justify-between">
      <span :class="planLabelClass">{{ roomLabel }}</span>
      <div class="gap-xxx-sm flex">
        <div
          role="group"
          :aria-label="t('studio.plan.view.group')"
          class="gap-xxx-sm flex"
        >
          <button
            type="button"
            :class="viewClass(view === 'perspective')"
            :aria-pressed="view === 'perspective'"
            @click="view = 'perspective'"
          >
            {{ t('studio.plan.view.perspective') }}
          </button>
          <button
            type="button"
            :class="viewClass(view === 'top')"
            :aria-pressed="view === 'top'"
            @click="view = 'top'"
          >
            {{ t('studio.plan.view.top') }}
          </button>
        </div>
        <button
          type="button"
          :class="switchClass(showGrid)"
          :aria-pressed="showGrid"
          @click="showGrid = !showGrid"
        >
          {{ t('studio.plan.view.grid') }}
        </button>
        <button
          type="button"
          :class="switchClass(showCones)"
          :aria-pressed="showCones"
          @click="showCones = !showCones"
        >
          {{ t('studio.plan.view.cones') }}
        </button>
      </div>
    </div>
    <BaseFrame
      active
      corners="all"
      class="min-h-0 flex-1"
      data-studio-plan-stage
    >
      <StudioPlanCanvas
        :view="view"
        :show-grid="showGrid"
        :show-cones="showCones"
      />
    </BaseFrame>
    <StudioDirectorPanel />
  </section>
</template>
