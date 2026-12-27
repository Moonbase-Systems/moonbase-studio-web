<script setup lang="ts">
import {
  BROWSER_PACKAGE_ID,
  browserPackageView,
  browserVersionsView,
  FACE_PACKAGE_ID,
  facePackageView,
} from '../../application/director-modules-view';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { planCaptionClass } from './studio-plan-classes';
import { takePackagesFocusRequest } from './studio-plan-panel-focus';
import StudioPlanPackageRow from './StudioPlanPackageRow.vue';

const { t } = useI18n();
const bridge = useBridgeConnectionStore();

const facePackage = computed(() => facePackageView(bridge.isOnline, bridge.hasDirectorModules, bridge.directorModules));
const browserPackage = computed(() =>
  browserPackageView(bridge.isOnline, bridge.hasDirectorModules, bridge.directorModules),
);
const browserVersions = computed(() =>
  browserVersionsView(bridge.isOnline, bridge.hasDirectorModules, bridge.directorModules),
);

const heading = ref<HTMLElement | null>(null);
const faceRow = ref<InstanceType<typeof StudioPlanPackageRow> | null>(null);
onMounted(async () => {
  if (takePackagesFocusRequest()) {
    await nextTick();
    if (!faceRow.value?.focusDownload()) {
      heading.value?.focus();
    }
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
    <StudioPlanPackageRow
      :id="FACE_PACKAGE_ID"
      ref="faceRow"
      :view="facePackage"
    />
    <StudioPlanPackageRow
      v-if="browserPackage"
      :id="BROWSER_PACKAGE_ID"
      :view="browserPackage"
      :versions="browserVersions"
    />
  </div>
</template>
