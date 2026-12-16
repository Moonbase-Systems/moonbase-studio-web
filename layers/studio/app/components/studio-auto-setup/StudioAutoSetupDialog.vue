<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui';

import { showsFitReason } from '../../application/auto-setup';
import { useAutoSetup } from '../../composables/useAutoSetup';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { optionTextActionClass } from '../studio-top-bar/studio-option-classes';
import AutoSetupQuestions from './AutoSetupQuestions.vue';
import AutoSetupResult from './AutoSetupResult.vue';

const { t } = useI18n();
const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();
const autoSetup = useAutoSetup();
const { answers } = autoSetup;

const STEP_TOTAL = 2;
const headingRef = ref<HTMLElement | null>(null);

const stepNumber = computed(() => (autoSetup.step.value === 'questions' ? 1 : 2));
const stepLabel = computed(() => t('studio.autoSetup.stepLabel', { current: stepNumber.value, total: STEP_TOTAL }));
const heading = computed(() =>
  t(autoSetup.step.value === 'questions' ? 'studio.autoSetup.questionsHeading' : 'studio.autoSetup.resultHeading'),
);

const blocked = computed(() => {
  const reason = autoSetup.availability.value.reason;
  return reason === null ? null : t(reason === 'no_project' ? 'studio.autoSetup.noProject' : 'studio.autoSetup.live');
});

function encoderLabel(id: string): string {
  if (id === 'auto') {
    return t('studio.options.values.auto');
  }
  return bridge.hello?.capabilities.encoders.find((encoder) => encoder.id === id)?.name ?? id;
}

/** Moves focus to the step heading so a screen reader starts reading the new step. */
function focusHeading(): void {
  void nextTick(() => headingRef.value?.focus());
}

watch(
  () => autoSetup.step.value,
  () => focusHeading(),
);

/** Focus stays on the dialog, so a screen reader reads the title first. Tab reaches the controls. */
function onOpenAutoFocus(event: Event): void {
  event.preventDefault();
}

/** Back to where the operator came from: the offer's button if it is still there, else the menu. */
function onCloseAutoFocus(event: Event): void {
  event.preventDefault();
  autoSetup.returnFocus();
}

function onApply(): void {
  autoSetup.apply();
}
</script>

<template>
  <DialogRoot v-model:open="autoSetup.dialogOpen.value">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50" />
      <DialogContent
        class="border-line bg-surface-container p-xxxx-lg gap-md fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-6.4rem)] w-[min(72rem,calc(100vw-3.2rem))] -translate-x-1/2 -translate-y-1/2 flex-col border outline-none"
        @open-auto-focus="onOpenAutoFocus"
        @close-auto-focus="onCloseAutoFocus"
      >
        <BaseFrameBrackets
          corners="all"
          tone="accent"
        />
        <div class="gap-md flex items-start justify-between">
          <div class="gap-tiny flex min-w-0 flex-col">
            <span class="text-label text-on-surface-dim truncate font-mono uppercase">
              {{ store.project?.name }}
            </span>
            <DialogTitle class="text-title text-on-surface font-sans font-light">
              {{ t('studio.autoSetup.title') }}
            </DialogTitle>
            <DialogDescription class="sr-only">
              {{ t('studio.autoSetup.description') }}
            </DialogDescription>
          </div>
          <DialogClose as-child>
            <BaseIconButton
              class="size-control"
              :label="t('studio.autoSetup.close')"
            >
              <Icon
                name="mdi:close"
                class="size-md"
              />
            </BaseIconButton>
          </DialogClose>
        </div>

        <div class="gap-tiny flex flex-col">
          <p
            class="text-label text-on-surface-dim font-mono uppercase"
            role="status"
          >
            {{ stepLabel }}
          </p>
          <h2
            ref="headingRef"
            tabindex="-1"
            class="text-body-lg text-on-surface font-sans outline-none"
          >
            {{ heading }}
          </h2>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto">
          <AutoSetupQuestions
            v-if="autoSetup.step.value === 'questions'"
            v-model:service="answers.service"
            v-model:priority="answers.priority"
            v-model:upload-text="answers.uploadText"
            v-model:upload-unknown="answers.uploadUnknown"
            :without-bridge="bridge.hello === null"
            @submit="autoSetup.next()"
          />
          <AutoSetupResult
            v-else-if="autoSetup.recommendation.value"
            :rows="autoSetup.rows.value"
            :warnings="autoSetup.recommendation.value.warnings"
            :fits="showsFitReason(autoSetup.recommendation.value)"
            :encoder-label="encoderLabel"
          />
        </div>

        <p
          v-if="blocked && autoSetup.step.value === 'result'"
          class="text-body-sm text-warning font-sans"
          role="status"
        >
          {{ blocked }}
        </p>
        <p
          v-if="autoSetup.applyFailed.value"
          class="text-body-sm text-error font-sans"
          role="alert"
        >
          {{ t('studio.autoSetup.applyFailed') }}
        </p>

        <div class="border-line gap-xx-lg pt-md flex items-center border-t">
          <template v-if="autoSetup.step.value === 'questions'">
            <button
              type="button"
              :class="[optionTextActionClass, 'disabled:text-on-surface-dim disabled:cursor-not-allowed']"
              :disabled="!autoSetup.canContinue.value"
              @click="autoSetup.next()"
            >
              {{ t('studio.autoSetup.next') }}
            </button>
          </template>
          <template v-else>
            <button
              type="button"
              :class="[optionTextActionClass, 'text-accent disabled:text-on-surface-dim disabled:cursor-not-allowed']"
              :disabled="!autoSetup.availability.value.canApply"
              @click="onApply"
            >
              {{ t('studio.autoSetup.apply') }}
            </button>
            <button
              type="button"
              :class="optionTextActionClass"
              @click="autoSetup.back()"
            >
              {{ t('studio.autoSetup.back') }}
            </button>
            <span class="text-body-x-sm text-on-surface-dim ml-auto font-sans">
              {{ t('studio.autoSetup.undoHint') }}
            </span>
          </template>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
