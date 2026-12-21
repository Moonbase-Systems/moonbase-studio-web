<script setup lang="ts">
import { cn } from '~/utils/index';

import type { DeckLane } from '../../application/director-deck-view';
import { DECK_THRESHOLD } from '../../application/director-deck-view';
import { deckLaneClass } from './director-deck-classes';
import { decimalFormat, deckLaneLabel, deckRuleName } from './director-deck-text';
import { planCaptionClass, planLabelClass } from './studio-plan-classes';

const props = defineProps<{
  lanes: DeckLane[];
  tone: 'accent' | 'warning';
  canPick: boolean;
  picking: string | null;
  limitsText: string;
}>();
const emit = defineEmits<{ pick: [sceneId: string] }>();

const { t, locale } = useI18n();

const enabled = (lane: DeckLane) => props.canPick && lane.effect !== 'onProgram' && props.picking === null;
const pick = (lane: DeckLane) => {
  if (enabled(lane)) {
    emit('pick', lane.sceneId);
  }
};
const colorOf = (lane: DeckLane) => {
  if (lane.state === 'program') {
    return props.tone === 'warning' ? 'text-warning' : 'text-accent';
  }
  return lane.state === 'ready' ? 'text-on-surface' : 'text-on-surface-dim';
};
const wordOf = (lane: DeckLane) => {
  if (lane.state === 'program') {
    return t('studio.director.program.onProgram');
  }
  return lane.state === 'ready' ? t('studio.director.deck.lane.ready') : '';
};
const scoreText = (lane: DeckLane) => (lane.score === null ? '—' : decimalFormat(locale.value, 2).format(lane.score));
const titleOf = (lane: DeckLane) => {
  const parts = lane.contributions.map(
    (part) => `${deckRuleName(t, part.rule)} ${decimalFormat(locale.value, 2).format(part.value)}`,
  );
  return [parts.join(' · '), t(`studio.director.deck.effect.${lane.effect}`)].filter(Boolean).join('\n');
};
const thresholdLeft = `${DECK_THRESHOLD * 100}%`;
</script>

<template>
  <div class="flex flex-col">
    <div class="flex h-[2rem] items-center">
      <span :class="[planLabelClass, 'w-[18rem] shrink-0']">{{ t('studio.director.deck.track.title') }}</span>
      <span class="relative h-full flex-1">
        <span
          :class="[planLabelClass, 'pr-xxx-sm absolute top-1/2 -translate-x-full -translate-y-1/2 whitespace-nowrap']"
          :style="{ left: thresholdLeft }"
        >
          {{ t('studio.director.deck.track.threshold') }}
        </span>
        <span
          :class="
            cn(
              planLabelClass,
              'absolute right-0 top-1/2 hidden -translate-y-1/2 min-[1600px]:inline',
              tone === 'warning' ? 'text-warning' : 'text-accent',
            )
          "
        >
          {{ t('studio.director.deck.track.program') }}
        </span>
      </span>
    </div>
    <ul :aria-label="t('studio.director.deck.track.title')">
      <li
        v-for="lane in lanes"
        :key="lane.sceneId"
      >
        <button
          type="button"
          :class="deckLaneClass(enabled(lane))"
          :aria-label="deckLaneLabel(t, locale, lane)"
          :aria-disabled="!enabled(lane)"
          :title="titleOf(lane)"
          @click="pick(lane)"
        >
          <span class="gap-xxx-sm flex w-[18rem] min-w-0 shrink-0 items-center">
            <span
              v-if="lane.key !== null"
              :class="[planLabelClass, 'w-[1.6rem]']"
              aria-hidden="true"
            >
              {{ lane.key }}
            </span>
            <span
              v-else
              class="w-[1.6rem]"
              aria-hidden="true"
            />
            <span
              class="flex-1 truncate"
              :class="colorOf(lane)"
            >
              {{ lane.name }}
            </span>
            <span class="pr-x-sm tabular-nums">{{ scoreText(lane) }}</span>
          </span>
          <span class="relative h-full flex-1 overflow-hidden">
            <span
              class="border-line absolute inset-x-0 top-1/2 border-t border-dashed"
              aria-hidden="true"
            />
            <span
              class="border-on-surface-dim absolute inset-y-0 border-l"
              :style="{ left: thresholdLeft }"
              aria-hidden="true"
            />
            <span
              class="gap-xxx-sm motion-safe:duration-short absolute top-[0.6rem] flex -translate-x-full items-center whitespace-nowrap motion-safe:transition-[left] motion-safe:ease-out"
              :class="colorOf(lane)"
              :style="{ left: `max(${lane.position * 100}%, 5.2rem)` }"
            >
              <span
                v-if="wordOf(lane)"
                :class="cn(planLabelClass, colorOf(lane))"
              >
                {{ wordOf(lane) }}
              </span>
              <svg
                aria-hidden="true"
                width="52"
                height="32"
                viewBox="0 0 52 32"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linejoin="round"
              >
                <path d="M14 10h20l14 6-14 6H14z" />
                <path d="M14 10L6 4v8M14 22l-8 6v-8M24 10v12" />
                <path
                  d="M10 16H2"
                  stroke-dasharray="3 3"
                />
              </svg>
            </span>
          </span>
        </button>
      </li>
    </ul>
    <div class="border-line pt-xxx-sm gap-xxx-sm flex flex-col border-t">
      <p :class="planCaptionClass">{{ t('studio.director.deck.track.hint') }}</p>
      <p :class="planCaptionClass">{{ limitsText }}</p>
    </div>
  </div>
</template>
