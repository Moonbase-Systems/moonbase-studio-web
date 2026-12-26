<script setup lang="ts">
import { cn } from '~/utils/index';

import {
  type PackageErrorKey,
  packageMegabytes,
  type PackageVersionsView,
  type PackageView,
} from '../../application/director-modules-view';
import { packageStateView } from '../../application/director-tab-view';
import { useBridgePackageCommands } from '../../composables/useBridgePackageCommands';
import { planButtonClass, planCaptionClass, planLabelClass } from './studio-plan-classes';
import StudioPlanPackageVersions from './StudioPlanPackageVersions.vue';
import StudioPlanProgressBar from './StudioPlanProgressBar.vue';

const props = defineProps<{
  /** The id of the package in Bridge, also the start of its text keys. */
  id: 'face' | 'browser';
  view: PackageView;
  /** Only for a package with versions to choose from. */
  versions?: PackageVersionsView | null;
}>();

const { t, locale } = useI18n();
const { installing, refused, install, choose } = useBridgePackageCommands(props.id);

const state = computed(() => packageStateView(props.view));
const licence = computed(() => {
  const bytes = props.view.sizeBytes;
  if (bytes === null) {
    return t(`studio.plan.panel.packages.${props.id}LicenceNoSize`);
  }
  return t(`studio.plan.panel.packages.${props.id}Licence`, { size: packageMegabytes(bytes, locale.value) });
});
const errorOf = (errorKey: PackageErrorKey) =>
  props.id === 'browser' && errorKey === 'loadFailed'
    ? t('studio.plan.panel.packages.errors.browserLoadFailed')
    : t(`studio.plan.panel.packages.errors.${errorKey}`);
const errorText = computed(() => {
  const { errorKey } = props.view;
  return errorKey ? t('studio.plan.panel.packages.failed', { error: errorOf(errorKey) }) : '';
});
const nextError = computed(() => {
  const errorKey = props.versions?.next?.errorKey;
  return errorKey ? errorOf(errorKey) : '';
});

const downloadButton = ref<HTMLButtonElement | null>(null);
defineExpose({
  /** Focuses the download button. `false` when there is none. */
  focusDownload: (): boolean => {
    downloadButton.value?.focus();
    return downloadButton.value !== null;
  },
});
</script>

<template>
  <BaseFrame
    as="section"
    :aria-labelledby="`studio-plan-package-${id}`"
    class="p-md gap-x-sm flex flex-col"
  >
    <div class="gap-xxx-sm flex items-baseline justify-between">
      <h3
        :id="`studio-plan-package-${id}`"
        class="text-body-md text-on-surface"
      >
        {{ t(`studio.plan.panel.packages.${id}`) }}
      </h3>
      <span
        v-if="state.key && !state.sentence"
        :class="planLabelClass"
      >
        {{ t(`studio.plan.panel.packages.state.${state.key}`, { percent: view.percent ?? 0 }) }}
      </span>
    </div>
    <p
      v-if="state.key && state.sentence"
      class="text-body-sm text-on-surface-dim"
    >
      {{ t(`studio.plan.panel.packages.state.${state.key}`) }}
    </p>
    <p :class="planCaptionClass">{{ t(`studio.plan.panel.packages.${id}About`) }} {{ licence }}</p>
    <StudioPlanProgressBar
      v-if="view.status === 'downloading'"
      :label="t('studio.plan.panel.packages.progressLabel', { name: t(`studio.plan.panel.packages.${id}`) })"
      :percent="view.percent ?? 0"
    />
    <p
      v-if="errorText"
      role="alert"
      class="text-body-x-sm text-error"
    >
      {{ errorText }}
    </p>
    <StudioPlanPackageVersions
      v-if="versions"
      :view="versions"
      :next-error="nextError"
      @choose="choose"
    />
    <p
      v-if="refused"
      role="alert"
      class="text-body-x-sm text-error"
    >
      {{ t('studio.plan.panel.packages.refused') }}
    </p>
    <button
      v-if="view.canInstall"
      ref="downloadButton"
      type="button"
      :class="cn(planButtonClass, 'w-full')"
      :disabled="installing"
      @click="install"
    >
      {{ t(view.status === 'failed' ? 'studio.plan.panel.packages.retry' : 'studio.plan.panel.packages.download') }}
    </button>
  </BaseFrame>
</template>
