<script setup lang="ts">
import { packageMegabytes, type PackageVersionsView } from '../../application/director-modules-view';
import { planLabelClass } from './studio-plan-classes';
import StudioPlanProgressBar from './StudioPlanProgressBar.vue';
import StudioPlanSelectField from './StudioPlanSelectField.vue';

const props = defineProps<{
  view: PackageVersionsView;
  /** The text of the error of `view.next`. */
  nextError: string;
}>();
/** `null`: automatic updates. The select shows what Bridge reports, so nothing changes here by itself. */
const emit = defineEmits<{ choose: [version: string | null] }>();

const { t, locale } = useI18n();

/** The value of the first option. No version has this name. */
const AUTOMATIC = 'automatic';
const texts = 'studio.plan.panel.packages.versions';

const choices = computed(() => [
  { value: AUTOMATIC, label: t(`${texts}.automatic`) },
  ...props.view.options.map(({ version, newest, downloadBytes }) => ({
    value: version,
    label: [
      version,
      ...(newest ? [t(`${texts}.newest`)] : []),
      ...(downloadBytes === null
        ? []
        : [t(`${texts}.downloadSize`, { size: packageMegabytes(downloadBytes, locale.value) })]),
    ].join(' · '),
  })),
]);
</script>

<template>
  <p class="gap-xxx-sm flex items-baseline justify-between">
    <span :class="planLabelClass">{{ t(`${texts}.${view.inUse ? 'inUse' : 'toDownload'}`) }}</span>
    <span class="text-label text-on-surface font-mono tabular-nums">{{ view.version }}</span>
  </p>
  <div class="flex flex-col">
    <StudioPlanSelectField
      :label="t(`${texts}.label`)"
      :model-value="view.chosen ?? AUTOMATIC"
      :choices="choices"
      @commit="emit('choose', $event === AUTOMATIC ? null : $event)"
    />
    <!-- Always in the page, so that a screen reader hears each new line. It reads only what changed, and the percent is left to the progress bar. -->
    <div
      role="status"
      aria-atomic="false"
      class="flex flex-col"
    >
      <p
        v-if="view.chosen !== null"
        class="pt-xxx-sm text-body-x-sm text-on-surface-dim"
      >
        {{ t(`${texts}.updatesOff`) }}
      </p>
      <p
        v-if="view.outdated"
        class="pt-xxx-sm text-body-sm text-warning"
      >
        {{ t(`${texts}.outdated`) }}
      </p>
      <p
        v-if="view.notice"
        class="pt-xxx-sm text-body-x-sm text-on-surface"
      >
        {{ t(`${texts}.${view.notice.kind}`, { version: view.notice.version }) }}
      </p>
      <p
        v-if="view.next"
        class="pt-xxx-sm text-body-x-sm"
        :class="view.next.state === 'failed' ? 'text-error' : 'text-on-surface'"
      >
        {{ t(`${texts}.next.${view.next.state}`, { version: view.next.version, error: nextError }) }}
        <span
          v-if="view.next.state === 'downloading'"
          aria-hidden="true"
          class="tabular-nums"
        >
          {{ view.next.percent }}%
        </span>
      </p>
    </div>
  </div>
  <StudioPlanProgressBar
    v-if="view.next && view.next.percent !== null"
    :label="t(`${texts}.progressLabel`, { version: view.next.version })"
    :percent="view.next.percent"
  />
</template>
