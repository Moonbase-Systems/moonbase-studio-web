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
  <div class="[container-type:inline-size]">
    <div class="gap-md [@container(min-width:110rem)]:gap-xx-lg grid grid-cols-3">
      <div class="gap-tiny flex min-w-0 flex-col">
        <span :class="planLabelClass">{{ t('studio.director.program.onProgram') }}</span>
        <span
          class="text-numeric-md [@container(min-width:110rem)]:text-title truncate font-light"
          :title="deckSceneTitle(t, bar)"
        >
          {{ deckSceneTitle(t, bar) }}
        </span>
        <span
          v-if="bar.program"
          :class="planLabelClass"
        >
          {{ deckProgramCaption(t, bar) }}
        </span>
        <p
          class="text-body-sm text-on-surface line-clamp-2"
          :title="deckReasonLine(t, locale, bar)"
        >
          {{ deckReasonLine(t, locale, bar) }}
        </p>
      </div>

      <div class="gap-tiny flex min-w-0 flex-col">
        <span :class="planLabelClass">{{ t('studio.director.deck.next') }}</span>
        <span
          class="text-numeric-md [@container(min-width:110rem)]:text-title text-on-surface-dim truncate font-light"
          :title="deck.next?.name ?? undefined"
        >
          {{ deck.next?.name ?? '—' }}
        </span>
        <p :class="planCaptionClass">{{ deckNoteText(t, locale, deck) }}</p>
        <button
          type="button"
          :class="[deckActionClass(cutEnabled), 'mt-tiny min-w-0 max-w-full self-start']"
          :aria-disabled="!cutEnabled"
          :title="deckCutLabel(t, deck)"
          :aria-label="deckCutLabel(t, deck)"
          data-director-cut
          @click="cut"
        >
          <svg
            aria-hidden="true"
            width="14"
            height="12"
            viewBox="0 0 14 12"
            class="flex-none"
            fill="currentColor"
          >
            <path d="M1 1l6 5-6 5zM7 1l6 5-6 5z" />
          </svg>
          <span class="truncate">{{ deckCutLabel(t, deck) }}</span>
        </button>
      </div>

      <div class="gap-tiny flex min-w-0 flex-col">
        <span :class="planLabelClass">{{ t('studio.director.deck.countdown') }}</span>
        <span class="text-numeric-md [@container(min-width:110rem)]:text-numeric-lg font-light tabular-nums">
          {{ deckCountdownText(locale, deck.countdownMs) }}
          <span
            v-if="deck.countdownMs !== null"
            class="text-body-sm [@container(min-width:110rem)]:text-title text-on-surface-dim"
          >
            {{ t('studio.director.deck.secondsUnit') }}
          </span>
        </span>
        <span
          v-if="deck.lock"
          class="gap-xxx-sm [@container(min-width:110rem)]:gap-x-sm flex flex-col [@container(min-width:110rem)]:flex-row [@container(min-width:110rem)]:items-center"
        >
          <StudioDirectorSegments
            class="w-full [@container(min-width:110rem)]:w-[16rem] [@container(min-width:110rem)]:flex-none"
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
  </div>
</template>
