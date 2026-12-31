<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui';

import { planTabClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { type CommanderPanel, useCommanderEditor } from '../../composables/useCommanderEditor';
import CommanderDevicePanel from './CommanderDevicePanel.vue';
import CommanderInspector from './CommanderInspector.vue';
import CommanderProfilePanel from './CommanderProfilePanel.vue';

const { t } = useI18n();
const editor = useCommanderEditor();

const PANELS = {
  control: CommanderInspector,
  profile: CommanderProfilePanel,
  device: CommanderDevicePanel,
} satisfies Record<CommanderPanel, unknown>;

const onTab = (value: string | number) => {
  editor.panel.value = value as CommanderPanel;
};
</script>

<template>
  <aside
    class="gap-md p-md flex min-h-0 min-w-0 flex-col"
    :aria-label="t('commander.panel.label')"
    data-tour="commander-side-panel"
  >
    <TabsRoot
      :model-value="editor.panel.value"
      class="gap-md flex min-h-0 flex-1 flex-col"
      @update:model-value="onTab"
    >
      <TabsList
        class="border-line flex shrink-0 border"
        :aria-label="t('commander.panel.label')"
      >
        <TabsTrigger
          v-for="(_, id) in PANELS"
          :key="id"
          :value="id"
          :class="planTabClass"
        >
          {{ t(`commander.panel.${id}`) }}
        </TabsTrigger>
      </TabsList>
      <!-- The padding leaves room for the focus frames of the controls at the edge. -->
      <TabsContent
        v-for="(panel, id) in PANELS"
        :key="id"
        :value="id"
        class="focus-visible:ring-accent -m-xxx-sm p-xxx-sm min-h-0 flex-1 overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-inset"
      >
        <component :is="panel" />
      </TabsContent>
    </TabsRoot>
  </aside>
</template>
