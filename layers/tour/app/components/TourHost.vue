<script setup lang="ts">
import type { BaseSpotlightMode } from '#layers/moonbase-core/app/components/base/base-spotlight';
import type { BaseTourCardProps } from '#layers/moonbase-core/app/components/base/base-tour-card';

import { tourCardState, tourCardWidget, tourSpotlightMode } from '../application/tour-card-view';
import { useTourAnchor } from '../composables/useTourAnchor';
import { useTourStore } from '../store/tour.store';

/** `topInset`: height in pixels of the bar at the top of the window. */
const { topInset = 0 } = defineProps<{ topInset?: number }>();

const { t } = useI18n();
const tours = useTourStore();
const target = useTourAnchor(() => tours.step);

const steps = computed(() => (tours.mode === 'internal' && tours.tour ? tours.stepsOf(tours.tour.id) : []));
const current = computed(() => steps.value.find((step) => step.current) ?? null);

/** A tour of Studio: the step, its state and the buttons. */
const internal = computed<BaseTourCardProps | null>(() => {
  const { card, step, bodyKey, position, tour } = tours;
  if (!card || !step || !bodyKey || !position || !tour) {
    return null;
  }
  const title = t(step.titleKey);
  const state = tourCardState(card.phase, current.value?.available ?? true);
  const reasonKey = current.value?.reasonKey;
  const statusTexts = {
    info: undefined,
    waiting: t('tour.waiting'),
    done: t('tour.done'),
    unavailable: reasonKey ? t(reasonKey) : undefined,
  };
  return {
    stepId: `${tour.id}/${step.id}`,
    label: t('tour.progress', position),
    title,
    body: t(bodyKey),
    state,
    statusText: statusTexts[state],
    progress: position,
    steps: steps.value.map((row) => ({
      id: row.step.id,
      title: t(row.step.titleKey),
      available: row.available,
      reason: row.reasonKey ? t(row.reasonKey) : undefined,
    })),
    primaryLabel: t(card.last ? 'tour.finish' : 'tour.next'),
    secondaryLabel: t('tour.back'),
    secondaryDisabled: !card.canBack,
    dismissLabel: card.last ? undefined : t('tour.skip'),
    announcement: t('tour.srStep', { ...position, title }),
    side: step.placement,
    topInset,
  };
});

/** A step another device shows: that device changes it, here the tour can only be skipped. */
const external = computed<BaseTourCardProps | null>(() => {
  const { external: shown, step, position } = tours;
  if (!shown || !position) {
    return null;
  }
  // Without its element on screen the card has only the label, and stands at the bottom of the window.
  const anchored = target.value ? step : null;
  const title = anchored ? t(anchored.titleKey) : undefined;
  return {
    stepId: `external/${shown.stepId}`,
    external: true,
    label: shown.label,
    title,
    body: anchored ? t(anchored.bodyKey) : undefined,
    progress: position,
    dismissLabel: t('tour.skip'),
    announcement: [shown.label, title].filter(Boolean).join('. '),
    side: anchored?.placement,
    topInset,
    foot: true,
  };
});

const card = computed(() => external.value ?? internal.value);
const widget = computed(() => tourCardWidget(card.value?.body, tours.widget));

const mode = computed<BaseSpotlightMode>(() => tourSpotlightMode(tours.card?.phase ?? null));
</script>

<template>
  <BaseSpotlight
    v-if="card"
    :target="target?.element ?? null"
    :mode="mode"
  >
    <!-- A key pressed on the card is for the card: undo and the other shortcuts must not reach the project. -->
    <div
      class="contents"
      @keydown.stop
    >
      <BaseTourCard
        v-bind="card"
        @primary="tours.next()"
        @secondary="tours.back()"
        @dismiss="tours.leave()"
      >
        <template
          v-if="widget"
          #default
        >
          <component :is="widget" />
        </template>
      </BaseTourCard>
    </div>
  </BaseSpotlight>
</template>
