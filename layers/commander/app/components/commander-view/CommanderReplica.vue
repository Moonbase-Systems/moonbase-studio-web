<script setup lang="ts">
import { planLabelClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import type { CommanderModule } from '../../models/commander-device.domain';
import { useCommanderStore } from '../../store/commander.store';
import CommanderModuleBlock from './CommanderModuleBlock.vue';

/** The modules as they stand on the desk: the left side from the outside in, `core`, the right side. */
const { t } = useI18n();
const commander = useCommanderStore();

type Place = { module: CommanderModule; inside: CommanderModule[] };

const places = computed<Place[]>(() => {
  const modules = commander.device?.modules ?? [];
  const inBay = (bayUid: string) =>
    modules
      .filter(({ bay }) => bay?.uid === bayUid)
      .sort((left, right) => (left.bay?.slot ?? 0) - (right.bay?.slot ?? 0));
  const side = ({ edge, position }: CommanderModule) => (edge === 'left' ? -position : edge === 'right' ? position : 0);
  return modules
    .filter(({ bay }) => bay === null)
    .sort((left, right) => side(left) - side(right))
    .map((module) => ({ module, inside: inBay(module.uid) }));
});
</script>

<template>
  <div class="min-h-0 min-w-0 flex-1 overflow-auto">
    <div class="gap-xxx-sm p-md mx-auto flex w-max items-start">
      <template
        v-for="{ module, inside } in places"
        :key="module.uid"
      >
        <section
          v-if="module.type === 'bay'"
          class="border-line gap-xxx-sm p-xxx-sm flex shrink-0 flex-col border border-dashed"
          :aria-label="t('commander.module.bay')"
          data-commander-module="bay"
        >
          <h3 :class="planLabelClass">{{ t('commander.module.bay') }}</h3>
          <CommanderModuleBlock
            v-for="item in inside"
            :key="item.uid"
            :module="item"
          />
          <p
            v-if="inside.length === 0"
            class="text-body-x-sm text-on-surface-dim"
          >
            {{ t('commander.module.bayEmpty') }}
          </p>
        </section>
        <CommanderModuleBlock
          v-else
          :module="module"
        />
      </template>
    </div>
  </div>
</template>
