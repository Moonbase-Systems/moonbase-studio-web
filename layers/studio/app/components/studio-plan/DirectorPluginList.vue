<script setup lang="ts">
import { cn } from '~/utils/index';

import type { DirectorChoice } from '../../application/director-plugins-view';
import { inspectorFocusRingClass } from '../properties-inspector/inspector-control-classes';
import DirectorPluginProblem from './DirectorPluginProblem.vue';
import { planCaptionClass, planLabelClass } from './studio-plan-classes';

const props = defineProps<{ choices: DirectorChoice[]; chosenId: string | null }>();
const emit = defineEmits<{ choose: [pluginId: string | null] }>();

const { t } = useI18n();

const badgeStates = {
  running: 'ok',
  starting: 'warning',
  available: 'idle',
  failed: 'error',
  unsupported: 'offline',
} as const;

const choose = (id: string | null, selectable = true) => {
  if (selectable && id !== props.chosenId) {
    emit('choose', id);
  }
};
const rowClass = (chosen: boolean, selectable: boolean) =>
  cn(
    'gap-tiny p-x-sm flex w-full min-w-0 flex-col items-stretch border text-left transition-colors duration-short',
    inspectorFocusRingClass,
    chosen ? 'border-accent' : 'border-line hover:border-on-surface-dim',
    !selectable && 'cursor-not-allowed border-dashed hover:border-line',
  );
</script>

<template>
  <ul
    :aria-label="t('studio.plan.panel.director.list.label')"
    class="gap-xxx-sm flex flex-col"
  >
    <li
      v-for="choice in choices"
      :key="choice.id"
    >
      <button
        type="button"
        :class="rowClass(choice.chosen, choice.selectable)"
        :aria-pressed="choice.chosen"
        :aria-disabled="!choice.selectable"
        :data-director-choice="choice.id"
        @click="choose(choice.id, choice.selectable)"
      >
        <span class="gap-x-sm flex items-baseline justify-between">
          <span
            class="text-body-sm min-w-0 truncate"
            :class="choice.chosen ? 'text-accent' : 'text-on-surface'"
          >
            {{ choice.name }}
          </span>
          <span :class="planLabelClass">{{ choice.version }}</span>
        </span>
        <span
          v-if="choice.description"
          :class="planCaptionClass"
        >
          {{ choice.description }}
        </span>
        <span
          v-if="choice.uses.length > 0"
          :class="planCaptionClass"
          data-director-uses
        >
          {{ choice.uses.map((use) => t(`studio.plan.panel.director.list.uses.${use}`)).join(' · ') }}
        </span>
        <BaseStatusBadge
          :state="badgeStates[choice.state]"
          :label="t(`studio.plan.panel.director.state.${choice.state}`)"
        />
      </button>
      <!-- Under the button, not in it: "Details" is a control of its own. -->
      <DirectorPluginProblem
        v-if="choice.problem"
        :problem="choice.problem"
        class="px-x-sm pt-tiny"
      />
    </li>
    <li>
      <button
        type="button"
        :class="rowClass(chosenId === null, true)"
        :aria-pressed="chosenId === null"
        data-director-choice=""
        @click="choose(null)"
      >
        <span
          class="text-body-sm"
          :class="chosenId === null ? 'text-accent' : 'text-on-surface'"
        >
          {{ t('studio.plan.panel.director.list.none') }}
        </span>
        <span :class="planCaptionClass">{{ t('studio.plan.panel.director.list.noneHint') }}</span>
      </button>
    </li>
  </ul>
</template>
