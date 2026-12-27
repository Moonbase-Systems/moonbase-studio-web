<script setup lang="ts">
import { cn } from '~/utils/index';

import { planLabelClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import type { CommanderUpdateChoice, CommanderUpdateStep } from '../../models/commander-update.domain';
import { useCommanderUpdateStore } from '../../store/commander-update.store';

/** Every module with its versions: a choice before the update, its course afterwards. */
const { t } = useI18n();
const update = useCommanderUpdateStore();

const nameOf = (uid: string, type: CommanderUpdateChoice['type']) => {
  const module = update.modules.find((item) => item.uid === uid);
  const name = t(`commander.module.${type}`);
  return module?.edge && !module.bay ? `${name} ${t(`commander.link.${module.edge}`)} ${module.position}` : name;
};

const TONES: Record<CommanderUpdateStep['state'], string> = {
  waiting: 'text-on-surface-dim',
  writing: 'text-accent',
  restarting: 'text-accent',
  done: 'text-accent',
  'rolled-back': 'text-warning',
  failed: 'text-warning',
};

const wordOf = (step: CommanderUpdateStep) => {
  if (step.state === 'writing') {
    return t('commander.update.state.writing', { percent: step.percent });
  }
  return step.reason ? t(`commander.update.reason.${step.reason}`) : t(`commander.update.state.${step.state}`);
};
</script>

<template>
  <ul class="border-line flex flex-col border-t">
    <template v-if="update.phase === 'choosing'">
      <li
        v-for="choice in update.choices"
        :key="choice.uid"
        class="border-line border-b"
      >
        <label class="h-row gap-x-sm text-body-sm grid grid-cols-[2rem_minmax(0,1fr)_auto_14rem] items-center">
          <input
            type="checkbox"
            class="accent-accent focus-visible:ring-accent outline-none focus-visible:ring-2"
            :checked="update.chosen.has(choice.uid)"
            :disabled="choice.to === null"
            :data-commander-update-choice="choice.type"
            @change="update.toggle(choice.uid)"
          />
          <span class="truncate">{{ nameOf(choice.uid, choice.type) }}</span>
          <span class="text-on-surface-dim tabular-nums">
            {{ choice.to && choice.relation !== 'same' ? `${choice.from} → ${choice.to}` : choice.from }}
          </span>
          <span
            :class="cn(planLabelClass, choice.relation === 'newer' && 'text-accent')"
            class="text-right"
          >
            {{ update.firmwares.length > 0 ? t(`commander.update.relation.${choice.relation}`) : '' }}
          </span>
        </label>
      </li>
    </template>
    <template v-else>
      <li
        v-for="step in update.shownSteps"
        :key="step.uid"
        class="border-line h-row gap-x-sm text-body-sm grid grid-cols-[minmax(0,1fr)_auto_minmax(14rem,auto)] items-center border-b"
        :data-commander-update-step="step.type"
      >
        <span class="truncate">{{ nameOf(step.uid, step.type) }}</span>
        <span class="text-on-surface-dim tabular-nums">{{ `${step.from} → ${step.to}` }}</span>
        <span
          class="text-right"
          :class="TONES[step.state]"
        >
          {{ wordOf(step) }}
        </span>
      </li>
    </template>
  </ul>
</template>
