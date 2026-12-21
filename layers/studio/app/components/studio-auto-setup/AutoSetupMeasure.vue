<script setup lang="ts">
import { formatMeasuredAt, type MeasurePhase } from '../../application/auto-setup-measure';

const props = defineProps<{
  phase: MeasurePhase;
  /** What the run is said to take, in seconds. */
  seconds: number;
  /** A measurement Bridge still holds that can be used as it is. */
  earlier: { at: string; adapter: string } | null;
  encoderLabel: (id: string) => string;
}>();

const { t, locale } = useI18n();

const running = computed(() => props.phase.kind === 'running' || props.phase.kind === 'starting');

/** The run as far as it is known. The bar fills as steps start, so it never claims a finished step. */
const progress = computed(() => (props.phase.kind === 'running' ? props.phase.progress : null));
const percent = computed(() => (progress.value ? ((progress.value.index - 1) / progress.value.total) * 100 : 0));

const progressText = computed(() => {
  const step = progress.value;
  if (!step) {
    return t('studio.autoSetup.measure.starting');
  }
  const params = { index: step.index, total: step.total, size: `${step.width}×${step.height}` };
  return step.kind === 'render'
    ? t('studio.autoSetup.measure.progress.render', params)
    : t('studio.autoSetup.measure.progress.encode', { ...params, encoder: props.encoderLabel(step.encoder ?? '') });
});

const message = computed(() => {
  if (props.phase.kind === 'ended') {
    return t(`studio.autoSetup.measure.outcome.${props.phase.outcome}`);
  }
  if (props.phase.kind === 'blocked') {
    return t(`studio.autoSetup.measure.blocked.${props.phase.by}`);
  }
  return null;
});

const earlierText = computed(() => {
  if (!props.earlier) {
    return null;
  }
  const time = formatMeasuredAt(props.earlier.at, locale.value);
  return t('studio.autoSetup.measure.earlier', { time, adapter: props.earlier.adapter });
});
</script>

<template>
  <div class="gap-sm flex max-w-[56rem] flex-col">
    <template v-if="running">
      <p
        class="text-body-sm text-on-surface font-sans"
        role="status"
      >
        {{ progressText }}
      </p>
      <div
        class="bg-line h-[0.3rem] w-full"
        aria-hidden="true"
      >
        <div
          class="bg-accent duration-short h-full transition-[width]"
          :style="{ width: `${percent}%` }"
        />
      </div>
      <p class="text-body-x-sm text-on-surface-dim font-sans">
        {{ t('studio.autoSetup.measure.hint') }}
      </p>
    </template>

    <template v-else>
      <p
        v-if="message"
        class="text-body-sm text-warning font-sans"
        role="status"
      >
        {{ message }}
      </p>
      <p
        v-if="phase.kind === 'ready' || phase.kind === 'blocked' || phase.kind === 'ended'"
        class="text-body-sm text-on-surface-dim font-sans"
      >
        {{ t('studio.autoSetup.measure.intro') }}
      </p>
      <p
        v-if="phase.kind === 'ready' || phase.kind === 'blocked' || phase.kind === 'ended'"
        class="text-body-sm text-on-surface-dim font-sans"
      >
        {{ t('studio.autoSetup.measure.duration', { seconds }) }}
        {{ t('studio.autoSetup.measure.stopStarts') }}
      </p>
      <p
        v-if="earlierText"
        class="text-body-sm text-on-surface font-sans"
      >
        {{ earlierText }}
      </p>
      <p class="text-body-x-sm text-on-surface-dim font-sans">
        {{ t('studio.autoSetup.measure.hint') }}
      </p>
    </template>
  </div>
</template>
