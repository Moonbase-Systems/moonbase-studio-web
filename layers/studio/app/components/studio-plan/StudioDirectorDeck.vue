<script setup lang="ts">
import { cn } from '~/utils/index';

import { useDirectorDeck } from '../../composables/useDirectorDeck';
import type { DirectorMode } from '../../models/bridge/contract.generated';
import { deckActionClass, deckResumeClass } from './director-deck-classes';
import { deckBadge, deckCurrentMode, deckFrameTone, deckLimitsText, deckStatusText } from './director-deck-text';
import { planCaptionClass, planLabelClass, planSegmentClass } from './studio-plan-classes';
import StudioDirectorLog from './StudioDirectorLog.vue';
import StudioDirectorOrbit from './StudioDirectorOrbit.vue';
import StudioDirectorReadouts from './StudioDirectorReadouts.vue';
import StudioDirectorSignals from './StudioDirectorSignals.vue';
import StudioDirectorTrack from './StudioDirectorTrack.vue';

const { t, locale } = useI18n();
const {
  bar,
  deck,
  bridgeVersion,
  pending,
  modeFailed,
  setMode,
  keepsAuto,
  canPick,
  picking,
  pickFailed,
  pickScene,
  pauseSupported,
  pauseFailed,
  pause,
} = useDirectorDeck();

const pauseHintId = useId();

const tone = computed(() => deckFrameTone(bar.value));
const currentMode = computed(() => (bar.value ? deckCurrentMode(bar.value) : null));
const badge = computed(() => (bar.value ? deckBadge(t, bar.value) : null));
const canPause = computed(() => bar.value?.status === 'auto' && !bar.value.paused);
const pauseEnabled = computed(() => pauseSupported.value && pending.value === null);
const showModeHint = computed(() => ['auto', 'manual', 'no-scenes'].includes(bar.value?.status ?? ''));
const hasResume = computed(() => bar.value?.canResume === true);

const modes = ['auto', 'manual'] as const;
/** `aria-disabled`, not `disabled`: a pressed button that turns inert would drop the keyboard focus. */
const modeDisabled = (mode: DirectorMode) => !bar.value?.canSetMode[mode] || pending.value !== null;
const chooseMode = (mode: DirectorMode) => {
  // "Back to auto" asks for `auto` while the director is in it, so it is not behind `canSetMode`.
  const allowed = mode === 'auto' && hasResume.value ? pending.value === null : !modeDisabled(mode);
  if (allowed) {
    void setMode(mode);
  }
};
const modeClass = (mode: DirectorMode) => {
  const active = currentMode.value === mode;
  return cn(
    planSegmentClass(active),
    'flex-none',
    active && mode === 'manual' && 'border-warning text-warning',
    !active && modeDisabled(mode) && 'cursor-not-allowed border-dashed hover:border-line hover:text-on-surface-dim',
  );
};
const doPause = () => {
  if (pauseEnabled.value) {
    void pause();
  }
};
</script>

<template>
  <BaseFrame
    as="section"
    active
    corners="diagonal"
    :tone="tone"
    :aria-label="t('studio.director.title')"
    class="p-md gap-md flex flex-col"
    data-studio-director-deck
  >
    <template v-if="bar && badge">
      <div class="gap-x-md gap-y-xxx-sm flex flex-wrap items-center">
        <span :class="planLabelClass">{{ t('studio.director.title') }}</span>
        <BaseStatusBadge
          live
          :state="badge.state"
          :label="badge.label"
        />
        <span class="flex-1" />
        <button
          v-if="hasResume"
          type="button"
          :class="[deckResumeClass, pending !== null && 'cursor-not-allowed']"
          :title="t('studio.director.resumeTitle')"
          :aria-disabled="pending !== null"
          data-director-resume
          @click="chooseMode('auto')"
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
        <button
          v-if="canPause"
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
          v-if="hasResume || canPause"
          aria-hidden="true"
          class="bg-line hidden h-[2.4rem] w-px min-[1780px]:block"
        />
        <div
          role="group"
          :aria-label="t('studio.director.mode.group')"
          class="gap-xxx-sm flex"
        >
          <button
            v-for="mode in modes"
            :key="mode"
            type="button"
            :class="modeClass(mode)"
            :aria-pressed="currentMode === mode"
            :aria-disabled="modeDisabled(mode)"
            @click="chooseMode(mode)"
          >
            {{ t(`studio.director.mode.${mode}`) }}
          </button>
        </div>
      </div>

      <div
        v-if="
          showModeHint ||
          (canPause && !pauseSupported) ||
          (deck.shown && !canPick) ||
          modeFailed ||
          pickFailed ||
          pauseFailed
        "
        class="gap-xxx-sm flex flex-col"
      >
        <p
          v-if="showModeHint"
          :class="[planCaptionClass, 'max-[1779px]:[@media(max-height:919px)]:sr-only']"
        >
          {{ t(keepsAuto ? 'studio.director.mode.hintKeepsAuto' : 'studio.director.mode.hint') }}
        </p>
        <p
          v-if="canPause && !pauseSupported"
          :id="pauseHintId"
          :class="planCaptionClass"
        >
          {{ t('studio.director.deck.pauseUnavailable') }}
        </p>
        <p
          v-if="deck.shown && !canPick"
          :class="planCaptionClass"
        >
          {{ t('studio.director.deck.notSynced') }}
        </p>
        <p
          v-if="modeFailed"
          role="alert"
          class="text-body-x-sm text-error"
        >
          {{ t('studio.director.status.modeFailed') }}
        </p>
        <p
          v-if="pickFailed"
          role="alert"
          class="text-body-x-sm text-error"
        >
          {{ t('studio.director.deck.pickFailed') }}
        </p>
        <p
          v-if="pauseFailed"
          role="alert"
          class="text-body-x-sm text-error"
        >
          {{ t('studio.director.deck.pauseFailed') }}
        </p>
      </div>

      <template v-if="deck.shown">
        <StudioDirectorReadouts
          :bar="bar"
          :deck="deck"
          :picking="picking"
          @cut="pickScene"
        />
        <div class="gap-md flex flex-wrap items-stretch">
          <StudioDirectorTrack
            class="min-w-0 flex-[3_1_52rem]"
            :lanes="deck.lanes"
            :tone="tone === 'warning' ? 'warning' : 'accent'"
            :can-pick="canPick"
            :picking="picking"
            :limits-text="deckLimitsText(t, locale, bar)"
            @pick="pickScene"
          />
          <StudioDirectorOrbit
            class="min-w-0 flex-[1_1_22rem]"
            :satellites="deck.satellites"
            :can-pick="canPick"
            :picking="picking"
            @pick="pickScene"
          />
        </div>
      </template>
      <template v-else>
        <p
          class="text-body-sm"
          :class="bar.status === 'failed' ? 'text-error' : 'text-on-surface-dim'"
        >
          {{ deckStatusText(t, bar, bridgeVersion) }}
        </p>
      </template>

      <div class="border-line pt-x-sm gap-x-xxxx-lg gap-y-md flex flex-wrap border-t">
        <StudioDirectorSignals
          v-if="deck.shown || bar.status === 'no-scenes'"
          class="min-w-0 flex-[1_1_32rem]"
          :bar="bar"
        />
        <StudioDirectorLog class="min-w-0 flex-[1_1_32rem]" />
      </div>
    </template>
    <span
      v-else
      :class="planLabelClass"
    >
      {{ t('studio.director.title') }}
    </span>
  </BaseFrame>
</template>
