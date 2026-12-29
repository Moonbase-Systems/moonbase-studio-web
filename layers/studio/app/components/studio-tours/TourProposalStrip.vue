<script setup lang="ts">
import { useTourStore } from '../../../../tour/app/store/tour.store';
import { useTourProgressStore } from '../../../../tour/app/store/tour-progress.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { BASICS_TOUR } from '../../tours/basics.tour';

const { t } = useI18n();
const tours = useTourStore();
const progress = useTourProgressStore();
const store = useStudioSessionStore();
const headingId = useId();
const startRef = useTemplateRef<HTMLButtonElement>('startRef');
const okRef = useTemplateRef<HTMLButtonElement>('okRef');

// Only who shows the proposal may register it: until it is answered, the automatic setup waits.
onScopeDispose(tours.registerOffer(BASICS_TOUR.id));

const shown = computed(() => (store.project ? tours.proposal : null));

/** The strip is gone during the tour. The focus comes back to the Help menu, where the tour can be resumed. */
function start() {
  document.querySelector<HTMLElement>('[data-tour="help-menu"]')?.focus();
  tours.start(BASICS_TOUR.id);
}

/** The pressed button is gone, so the focus goes to the first one of what came in its place. */
async function turnHintsOff() {
  progress.turnHintsOff();
  await nextTick();
  okRef.value?.focus();
}

async function undo() {
  progress.undoHintsOff();
  await nextTick();
  startRef.value?.focus();
}

const boxClass = 'border-line bg-surface-container gap-sm p-md mx-md mt-md flex shrink-0 flex-col border';
const titleClass = 'text-title text-on-surface font-sans font-light';
const buttonClass =
  'text-body-sm whitespace-nowrap focus-visible:ring-accent focus-visible:ring-offset-surface-container font-sans outline-none focus-visible:ring-2 focus-visible:ring-offset-2';
const primaryClass = 'text-accent hover:text-accent-dim';
const secondaryClass = 'text-on-surface hover:text-accent';
</script>

<template>
  <section
    v-if="shown === 'tour'"
    :class="boxClass"
    :aria-labelledby="headingId"
    data-tour-proposal
  >
    <h2
      :id="headingId"
      :class="titleClass"
    >
      {{ t('tour.offer.title') }}
    </h2>
    <p class="text-body-sm text-on-surface-dim font-sans">
      {{ t('tour.offer.body') }}
    </p>
    <div class="gap-x-md gap-y-xxx-sm flex flex-wrap items-center">
      <button
        ref="startRef"
        type="button"
        :class="[buttonClass, primaryClass]"
        @click="start"
      >
        {{ t('tour.offer.start') }}
      </button>
      <button
        type="button"
        :class="[buttonClass, secondaryClass]"
        @click="progress.skipOffer()"
      >
        {{ t('tour.offer.skip') }}
      </button>
      <button
        type="button"
        :class="[buttonClass, 'text-on-surface-dim hover:text-accent ml-auto']"
        @click="turnHintsOff"
      >
        {{ t('tour.hintsOff') }}
      </button>
    </div>
  </section>
  <!-- Always here: a screen reader reads only what comes into a region it already knows. -->
  <div
    role="status"
    class="shrink-0"
  >
    <div
      v-if="shown === 'hints-off'"
      :class="boxClass"
      data-tour-hints-off
    >
      <div class="gap-xxx-sm flex flex-col">
        <p class="text-label text-on-surface-dim font-mono uppercase">
          {{ t('tour.hintsOffDone.label') }}
        </p>
        <h2 :class="titleClass">
          {{ t('tour.hintsOffDone.title') }}
        </h2>
      </div>
      <p class="text-body-sm text-on-surface-dim font-sans">
        {{ t('tour.hintsOffDone.body') }}
      </p>
      <div class="gap-md flex items-center">
        <button
          ref="okRef"
          type="button"
          :class="[buttonClass, primaryClass]"
          @click="progress.closeHintsOffNotice()"
        >
          {{ t('tour.hintsOffDone.ok') }}
        </button>
        <button
          type="button"
          :class="[buttonClass, secondaryClass]"
          @click="undo"
        >
          {{ t('tour.hintsOffDone.undo') }}
        </button>
      </div>
    </div>
  </div>
</template>
