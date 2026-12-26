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

const props = defineProps<{
  bar: DirectorBarView;
  deck: DirectorDeckView;
  picking: string | null;
  cancelling: boolean;
}>();
const emit = defineEmits<{ cut: [sceneId: string]; cancel: [id: string] }>();

const { t, locale } = useI18n();

const cutEnabled = computed(() => props.deck.canCut && props.picking === null);
const cut = () => {
  if (cutEnabled.value && props.deck.next) {
    emit('cut', props.deck.next.sceneId);
  }
};
const cancelEnabled = computed(() => props.deck.canCancel && !props.cancelling);
const cancel = () => {
  if (cancelEnabled.value && props.deck.next) {
    emit('cancel', props.deck.next.id);
  }
};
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
        <div class="gap-xxx-sm mt-tiny flex min-w-0 flex-wrap">
          <button
            type="button"
            :class="[deckActionClass(cutEnabled), 'min-w-0 max-w-full']"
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
          <button
            type="button"
            :class="deckActionClass(cancelEnabled)"
            :aria-disabled="!cancelEnabled"
            :title="t('studio.director.deck.cancelNextTitle')"
            data-director-cancel-next
            @click="cancel"
          >
            {{ t('studio.director.deck.cancelNext') }}
          </button>
        </div>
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
      </div>
    </div>
  </div>
</template>
