<script setup lang="ts">
import { BROWSER_PACKAGE_ID, browserPackageView, browserVersionsView } from '../../application/director-modules-view';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { planCaptionClass } from './studio-plan-classes';
import StudioPlanPackageRow from './StudioPlanPackageRow.vue';

const { t } = useI18n();
const bridge = useBridgeConnectionStore();

const browserPackage = computed(() =>
  browserPackageView(bridge.isOnline, bridge.hasDirectorModules, bridge.directorModules),
);
const browserVersions = computed(() =>
  browserVersionsView(bridge.isOnline, bridge.hasDirectorModules, bridge.directorModules),
);
</script>

<template>
  <div
    class="gap-md flex flex-col"
    data-studio-plan-packages-tab
  >
    <h2 class="text-title text-on-surface font-light">
      {{ t('studio.plan.panel.packages.title') }}
    </h2>
    <p :class="planCaptionClass">{{ t('studio.plan.panel.packages.intro') }}</p>
    <StudioPlanPackageRow
      v-if="browserPackage"
      :id="BROWSER_PACKAGE_ID"
      :view="browserPackage"
      :versions="browserVersions"
    />
    <p
      v-else
      class="text-body-sm text-on-surface-dim"
    >
      {{ t('studio.plan.panel.packages.none') }}
    </p>
  </div>
</template>
