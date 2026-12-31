<script setup lang="ts">
import { planLabelClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { placesOf, warningOf } from '../../application/commander-places';
import { useCommanderStore } from '../../store/commander.store';
import { textActionClass, warningClass } from './commander-classes';
import CommanderModuleBlock from './CommanderModuleBlock.vue';

const { t } = useI18n();
const commander = useCommanderStore();

const places = computed(() =>
  placesOf(commander.device?.modules ?? []).map((place) => ({ ...place, warning: warningOf(place.module) })),
);
</script>

<template>
  <div
    class="min-h-0 min-w-0 flex-1 overflow-auto"
    data-tour="commander-replica"
  >
    <div
      class="gap-xxx-sm p-md mx-auto flex w-max items-start"
      data-tour="commander-control"
    >
      <template
        v-for="{ module, inside, warning } in places"
        :key="module.uid"
      >
        <section
          v-if="module.type === 'bay'"
          class="border-line gap-xxx-sm p-xxx-sm flex shrink-0 flex-col border border-dashed"
          :aria-label="t('commander.module.bay')"
          data-commander-module="bay"
        >
          <header class="gap-x-sm flex items-baseline justify-between">
            <h3 :class="planLabelClass">{{ t('commander.module.bay') }}</h3>
            <!-- A bay has no light of its own, so an empty one cannot be pointed out. -->
            <button
              v-if="inside.length > 0"
              type="button"
              :class="textActionClass"
              :title="t('commander.module.identifyBay')"
              data-commander-identify-bay
              @click="commander.identify(module.uid)"
            >
              {{ t('commander.module.identify') }}
            </button>
          </header>
          <p
            v-if="warning"
            :class="warningClass"
          >
            {{ t(warning) }}
          </p>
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
