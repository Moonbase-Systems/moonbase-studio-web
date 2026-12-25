<script setup lang="ts">
import { planLabelClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { placesOf } from '../../application/commander-places';
import type { CommanderUpdateStep } from '../../models/commander-update.domain';
import { useCommanderUpdateStore } from '../../store/commander-update.store';
import CommanderUpdateModule from './CommanderUpdateModule.vue';

/** The set as it stands on the desk. The list below says the same in words. */
const { t } = useI18n();
const update = useCommanderUpdateStore();

const places = computed(() => placesOf(update.modules));
const planned = computed(() => new Set(update.phase === 'choosing' ? update.chosen : []));

const stepOf = (uid: string): CommanderUpdateStep | null => {
  const step = update.shownSteps.find((item) => item.uid === uid);
  const choice = update.choices.find((item) => item.uid === uid);
  if (step || !choice || !planned.value.has(uid)) {
    return step ?? null;
  }
  return { ...choice, to: choice.to ?? '', state: 'waiting', percent: 0, reason: null };
};

/** A bay is a frame around its modules, so its line shows how it does. */
const bayTone = (uid: string) => {
  const state = stepOf(uid)?.state;
  if (state === 'failed' || state === 'rolled-back') {
    return 'border-warning';
  }
  if (state === 'writing' || state === 'restarting') {
    return 'border-accent animate-pulse motion-reduce:animate-none';
  }
  return state === 'done' ? 'border-accent' : 'border-line';
};
</script>

<template>
  <div
    class="overflow-x-auto"
    aria-hidden="true"
  >
    <div class="gap-x-sm mx-auto flex w-max items-end">
      <div
        v-for="{ module, inside } in places"
        :key="module.uid"
        class="gap-xxx-sm flex flex-col items-center"
      >
        <div
          v-if="module.type === 'bay'"
          class="gap-xxx-sm p-xxx-sm duration-medium flex flex-col border border-dashed transition-colors"
          :class="bayTone(module.uid)"
          :data-state="stepOf(module.uid)?.state"
        >
          <CommanderUpdateModule
            v-for="item in inside"
            :key="item.uid"
            :module="item"
            :step="stepOf(item.uid)"
          />
        </div>
        <CommanderUpdateModule
          v-else
          :module="module"
          :step="stepOf(module.uid)"
        />
        <span :class="planLabelClass">{{ t(`commander.module.${module.type}`) }}</span>
      </div>
    </div>
  </div>
</template>
