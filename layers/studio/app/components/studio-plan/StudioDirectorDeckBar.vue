<script setup lang="ts">
import { useDirectorDeck } from '../../composables/useDirectorDeck';
import { deckActionClass, deckResumeClass } from './director-deck-classes';
import {
  deckBadge,
  deckBarNote,
  deckCutLabel,
  deckFrameTone,
  deckSceneTitle,
  deckStatusText,
} from './director-deck-text';
import { planButtonClass, planCaptionClass, planLabelClass } from './studio-plan-classes';

const { t, locale } = useI18n();
const emit = defineEmits<{ expand: [] }>();
const {
  bar,
  deck,
  bridgeVersion,
  pending,
  modeFailed,
  setMode,
  picking,
  pickFailed,
  pickScene,
  pauseSupported,
  pauseFailed,
  pause,
  cancelling,
  cancelFailed,
  cancelNext,
} = useDirectorDeck();

const pauseHintId = useId();

const tone = computed(() => deckFrameTone(bar.value));
const badge = computed(() => (bar.value ? deckBadge(t, bar.value) : null));
const canPause = computed(() => bar.value?.status === 'auto' && !bar.value.paused);
const pauseEnabled = computed(() => pauseSupported.value && pending.value === null);
const canTurnAuto = computed(() => bar.value?.status === 'manual');
const autoEnabled = computed(() => bar.value?.canSetMode.auto === true && pending.value === null);
const cutEnabled = computed(() => deck.value.canCut && picking.value === null);

const resume = () => {
  if (pending.value === null) {
    void setMode('auto');
  }
};
const turnAuto = () => {
  if (autoEnabled.value) {
    void setMode('auto');
  }
};
const doPause = () => {
  if (pauseEnabled.value) {
    void pause();
  }
};
const cancel = () => {
  if (deck.value.canCancel && deck.value.next && !cancelling.value) {
    void cancelNext(deck.value.next.id);
  }
};
const cut = () => {
  if (cutEnabled.value && deck.value.next) {
    void pickScene(deck.value.next.sceneId);
  }
};
</script>

<template>
  <!-- The collapsed desk of the "Plan layout": state, Program, Next and the one control of auto. -->
  <BaseFrame
    as="section"
    :tone="tone"
    :aria-label="t('studio.director.title')"
    class="px-md py-x-sm gap-x-md gap-y-xxx-sm flex flex-wrap items-center"
    data-studio-director-deck-bar
  >
    <BaseStatusBadge
      v-if="badge"
      live
      :state="badge.state"
      :label="badge.label"
    />
    <span
      v-else
      :class="planLabelClass"
    >
      {{ t('studio.director.title') }}
    </span>
    <template v-if="bar && deck.shown">
      <span class="gap-x-sm flex min-w-0 items-baseline">
        <span :class="planLabelClass">{{ t('studio.director.program.onProgram') }}</span>
        <span class="text-body-sm truncate">{{ deckSceneTitle(t, bar) }}</span>
      </span>
      <span class="gap-x-sm flex min-w-0 items-baseline">
        <span :class="planLabelClass">{{ t('studio.director.deck.next') }}</span>
        <span class="text-body-sm text-on-surface-dim truncate">{{ deck.next?.name ?? '—' }}</span>
        <span
          v-if="deckBarNote(t, locale, deck)"
          :class="planCaptionClass"
        >
          {{ deckBarNote(t, locale, deck) }}
        </span>
      </span>
    </template>
    <p
      v-else-if="bar"
      :class="[planCaptionClass, 'min-w-0 truncate']"
    >
      {{ deckStatusText(t, bar, bridgeVersion) }}
    </p>
    <span class="flex-1" />
    <button
      v-if="bar?.canResume"
      type="button"
      :class="[deckResumeClass, pending !== null && 'cursor-not-allowed']"
      :title="t('studio.director.resumeTitle')"
      :aria-disabled="pending !== null"
      data-director-resume
      @click="resume"
    >
      <svg
        aria-hidden="true"
        width="12"
        height="12"
        viewBox="0 0 12 12"
        fill="currentColor"
      >
        <path d="M2 1l9 5-9 5z" />
      </svg>
      {{ t('studio.director.resume') }}
    </button>
    <template v-else-if="canPause">
      <button
        type="button"
        :class="deckActionClass(pauseEnabled)"
        :title="t('studio.director.deck.pauseTitle')"
        :aria-disabled="!pauseEnabled"
        :aria-describedby="pauseSupported ? undefined : pauseHintId"
        data-director-pause
        @click="doPause"
      >
        <svg
          aria-hidden="true"
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="currentColor"
        >
          <path d="M2 1h3v10H2zM7 1h3v10H7z" />
        </svg>
        {{ t('studio.director.deck.pause') }}
      </button>
      <span
        v-if="!pauseSupported"
        :id="pauseHintId"
        class="sr-only"
      >
        {{ t('studio.director.deck.pauseUnavailable') }}
      </span>
    </template>
    <button
      v-else-if="canTurnAuto"
      type="button"
      :class="deckActionClass(autoEnabled)"
      :aria-disabled="!autoEnabled"
      data-director-auto-on
      @click="turnAuto"
    >
      {{ t('studio.director.deck.autoOn') }}
    </button>
    <button
      v-if="bar && deck.shown"
      type="button"
      :class="deckActionClass(cutEnabled)"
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
    <button
      v-if="bar && deck.shown"
      type="button"
      :class="deckActionClass(deck.canCancel && !cancelling)"
      :aria-disabled="!deck.canCancel || cancelling"
      data-director-cancel-next
      @click="cancel"
    >
      {{ t('studio.director.deck.cancelNext') }}
    </button>
    <button
      type="button"
      :class="planButtonClass"
      @click="emit('expand')"
    >
      {{ t('studio.director.deck.show') }}
    </button>
    <p
      v-if="modeFailed"
      role="alert"
      class="text-body-x-sm text-error basis-full"
    >
      {{ t('studio.director.status.modeFailed') }}
    </p>
    <p
      v-if="pickFailed"
      role="alert"
      class="text-body-x-sm text-error basis-full"
    >
      {{ t('studio.director.deck.pickFailed') }}
    </p>
    <p
      v-if="pauseFailed"
      role="alert"
      class="text-body-x-sm text-error basis-full"
    >
      {{ t('studio.director.deck.pauseFailed') }}
    </p>
    <p
      v-if="cancelFailed"
      role="alert"
      class="text-body-x-sm text-error basis-full"
    >
      {{ t('studio.director.deck.cancelFailed') }}
    </p>
  </BaseFrame>
</template>
