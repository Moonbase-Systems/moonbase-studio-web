<script setup lang="ts">
import type { DirectorBarView } from '../../application/director-bar-view';
import type { DirectorDeckView } from '../../application/director-deck-view';
import { deckActionClass } from './director-deck-classes';
import {
  deckCountdownText,
  deckCutLabel,
  deckNoteText,
  deckProgramCaption,
  deckReasonLine,
  deckSceneTitle,
} from './director-deck-text';
import { planCaptionClass, planLabelClass } from './studio-plan-classes';
import StudioDirectorSegments from './StudioDirectorSegments.vue';

const props = defineProps<{ bar: DirectorBarView; deck: DirectorDeckView; picking: string | null }>();
const emit = defineEmits<{ cut: [sceneId: string] }>();

const { t, locale } = useI18n();

const cutEnabled = computed(() => props.deck.canCut && props.picking === null);
const cut = () => {
  if (cutEnabled.value && props.deck.next) {
    emit('cut', props.deck.next.sceneId);
  }
};
const lockSeconds = computed(() =>
  props.deck.lock ? deckCountdownText(locale.value, props.deck.lock.remainingMs) : '',
);
</script>

<template>
  <div class="gap-xx-lg flex flex-wrap">
    <div class="gap-tiny flex min-w-0 flex-[1_1_18rem] flex-col">
      <span :class="planLabelClass">{{ t('studio.director.program.onProgram') }}</span>
      <span class="text-title truncate font-light">{{ deckSceneTitle(t, bar) }}</span>
      <span
        v-if="bar.program"
        :class="planLabelClass"
      >
        {{ deckProgramCaption(t, bar) }}
      </span>
      <p class="text-body-sm text-on-surface">{{ deckReasonLine(t, locale, bar) }}</p>
    </div>

    <div class="gap-tiny flex min-w-0 flex-[1_1_18rem] flex-col">
      <span :class="planLabelClass">{{ t('studio.director.deck.next') }}</span>
      <span class="text-title text-on-surface-dim truncate font-light">{{ deck.next?.name ?? '—' }}</span>
      <p :class="planCaptionClass">{{ deckNoteText(t, locale, deck) }}</p>
      <button
        type="button"
        :class="[deckActionClass(cutEnabled), 'mt-tiny self-start']"
        :aria-disabled="!cutEnabled"
        data-director-cut
        @click="cut"
      >
        <svg
          aria-hidden="true"
          width="14"
          height="12"
          viewBox="0 0 14 12"
          fill="currentColor"
        >
          <path d="M1 1l6 5-6 5zM7 1l6 5-6 5z" />
        </svg>
        {{ deckCutLabel(t, deck) }}
      </button>
    </div>

    <div class="gap-tiny flex min-w-0 flex-[1_1_18rem] flex-col">
      <span :class="planLabelClass">{{ t('studio.director.deck.countdown') }}</span>
      <span class="text-numeric-lg font-light tabular-nums">
        {{ deckCountdownText(locale, deck.countdownMs) }}
        <span
          v-if="deck.countdownMs !== null"
          class="text-title text-on-surface-dim"
        >
          {{ t('studio.director.deck.secondsUnit') }}
        </span>
      </span>
      <span
        v-if="deck.lock"
        class="gap-x-sm flex items-center"
      >
        <StudioDirectorSegments
          class="w-[16rem] flex-none"
          :lit="deck.lock.lit"
          :tone="deck.lock.lit === 10 ? 'dim' : 'warning'"
        />
        <span :class="planLabelClass">
          {{
            deck.lock.remainingMs > 0
              ? t('studio.director.deck.lock.held', { seconds: lockSeconds })
              : t('studio.director.deck.lock.free')
          }}
        </span>
      </span>
    </div>
  </div>
</template>
