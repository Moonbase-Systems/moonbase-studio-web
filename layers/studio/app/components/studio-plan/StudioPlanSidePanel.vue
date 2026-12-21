<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui';

import {
  panelTabAfterSelection,
  parseStudioPanelTab,
  STUDIO_PANEL_TABS,
  STUDIO_PLAN_STORAGE,
} from '../../application/studio-plan-layout';
import { useStoredChoice } from '../../composables/useStoredChoice';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { planTabClass } from './studio-plan-classes';
import StudioPlanDirectorTab from './StudioPlanDirectorTab.vue';
import StudioPlanInspector from './StudioPlanInspector.vue';
import StudioPlanPackagesTab from './StudioPlanPackagesTab.vue';

const { t } = useI18n();
const store = useStudioSessionStore();

const tab = useStoredChoice(STUDIO_PLAN_STORAGE.panel, parseStudioPanelTab);

/** Picking an item on the plan or in the list opens "Element". Focus stays where it was. */
watch(
  () => store.studioSelection,
  (next, previous) => {
    tab.value = panelTabAfterSelection(tab.value, previous ?? null, next ?? null);
  },
);

const onTab = (value: string | number) => {
  tab.value = parseStudioPanelTab(String(value));
};

const panelClass =
  'min-h-0 flex-1 overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent';
</script>

<template>
  <aside
    :aria-label="t('studio.plan.panel.label')"
    class="px-md py-md gap-md flex min-h-0 min-w-0 flex-col"
  >
    <TabsRoot
      :model-value="tab"
      class="gap-md flex min-h-0 flex-1 flex-col"
      @update:model-value="onTab"
    >
      <TabsList
        :aria-label="t('studio.plan.panel.label')"
        class="border-line flex shrink-0 border"
      >
        <TabsTrigger
          v-for="id in STUDIO_PANEL_TABS"
          :key="id"
          :value="id"
          :class="planTabClass"
        >
          {{ t(`studio.plan.panel.tabs.${id}`) }}
        </TabsTrigger>
      </TabsList>
      <TabsContent
        value="element"
        :class="panelClass"
      >
        <StudioPlanInspector />
      </TabsContent>
      <TabsContent
        value="director"
        :class="panelClass"
      >
        <StudioPlanDirectorTab @open-packages="tab = 'packages'" />
      </TabsContent>
      <TabsContent
        value="packages"
        :class="panelClass"
      >
        <StudioPlanPackagesTab />
      </TabsContent>
    </TabsRoot>
  </aside>
</template>
