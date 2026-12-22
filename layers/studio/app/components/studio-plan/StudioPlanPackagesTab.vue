<script setup lang="ts">
import { cn } from '~/utils/index';

import { FACE_PACKAGE_ID, facePackageView } from '../../application/director-modules-view';
import { packageStateView } from '../../application/director-tab-view';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { planButtonClass, planCaptionClass, planLabelClass } from './studio-plan-classes';
import { takePackagesFocusRequest } from './studio-plan-panel-focus';

const { t, locale } = useI18n();
const bridge = useBridgeConnectionStore();

const facePackage = computed(() => facePackageView(bridge.isOnline, bridge.hasDirectorModules, bridge.directorModules));
const state = computed(() => packageStateView(facePackage.value));
const packageSize = computed(() => {
  const bytes = facePackage.value.sizeBytes;
  return bytes === null
    ? null
    : new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }).format(bytes / 1_000_000);
});
const packageErrorText = computed(() => {
  const { errorKey } = facePackage.value;
  return errorKey
    ? t('studio.plan.panel.packages.failed', { error: t(`studio.plan.panel.packages.errors.${errorKey}`) })
    : '';
});

const installing = ref(false);
const installRefused = ref(false);
const installFace = async () => {
  if (!facePackage.value.canInstall || installing.value) {
    return;
  }
  installing.value = true;
  installRefused.value = false;
  const result = await bridge.installDirectorModule(FACE_PACKAGE_ID);
  installing.value = false;
  installRefused.value = !result.ok;
};

const heading = ref<HTMLElement | null>(null);
const downloadButton = ref<HTMLButtonElement | null>(null);
onMounted(async () => {
  if (takePackagesFocusRequest()) {
    await nextTick();
    (downloadButton.value ?? heading.value)?.focus();
  }
});
</script>

<template>
  <div
    class="gap-md flex flex-col"
    data-studio-plan-packages-tab
  >
    <h2
      ref="heading"
      tabindex="-1"
      class="text-title text-on-surface font-light outline-none"
    >
      {{ t('studio.plan.panel.packages.title') }}
    </h2>
    <p :class="planCaptionClass">{{ t('studio.plan.panel.packages.intro') }}</p>
    <BaseFrame
      as="section"
      aria-labelledby="studio-plan-package-face"
      class="p-md gap-x-sm flex flex-col"
    >
      <div class="gap-xxx-sm flex items-baseline justify-between">
        <h3
          id="studio-plan-package-face"
          class="text-body-md text-on-surface"
        >
          {{ t('studio.plan.panel.packages.face') }}
        </h3>
        <span
          v-if="state.key && !state.sentence"
          :class="planLabelClass"
        >
          {{ t(`studio.plan.panel.packages.state.${state.key}`, { percent: facePackage.percent ?? 0 }) }}
        </span>
      </div>
      <p
        v-if="state.key && state.sentence"
        class="text-body-sm text-on-surface-dim"
      >
        {{ t(`studio.plan.panel.packages.state.${state.key}`) }}
      </p>
      <p :class="planCaptionClass">
        {{ t('studio.plan.panel.packages.faceAbout') }}
        {{
          packageSize !== null
            ? t('studio.plan.panel.packages.licence', { size: packageSize })
            : t('studio.plan.panel.packages.licenceNoSize')
        }}
      </p>
      <div
        v-if="facePackage.status === 'downloading'"
        role="progressbar"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="facePackage.percent ?? 0"
        :aria-label="t('studio.plan.panel.packages.progressLabel', { name: t('studio.plan.panel.packages.face') })"
        class="gap-tiny flex"
      >
        <span
          v-for="i in 20"
          :key="i"
          aria-hidden="true"
          class="h-xxx-sm flex-1"
          :class="i <= Math.round((facePackage.percent ?? 0) / 5) ? 'bg-accent' : 'bg-surface-container-high'"
        />
      </div>
      <p
        v-if="packageErrorText"
        role="alert"
        class="text-body-x-sm text-error"
      >
        {{ packageErrorText }}
      </p>
      <p
        v-if="installRefused"
        role="alert"
        class="text-body-x-sm text-error"
      >
        {{ t('studio.plan.panel.packages.refused') }}
      </p>
      <button
        v-if="facePackage.status === 'missing' || facePackage.status === 'failed'"
        ref="downloadButton"
        type="button"
        :class="cn(planButtonClass, 'w-full')"
        :disabled="!facePackage.canInstall || installing"
        @click="installFace"
      >
        {{
          t(
            facePackage.status === 'failed'
              ? 'studio.plan.panel.packages.retry'
              : 'studio.plan.panel.packages.download',
          )
        }}
      </button>
    </BaseFrame>
  </div>
</template>
