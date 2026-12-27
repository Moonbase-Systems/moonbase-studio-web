<script setup lang="ts">
import { inspectorFocusRingClass } from '../../../../studio/app/components/properties-inspector/inspector-control-classes';
import { planLabelClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import type { CommanderVersionRow } from '../../application/commander-versions';
import CommanderModulePicture, { moduleWidth } from './CommanderModulePicture.vue';

/**
 * The set as it stands on the desk. Each module takes its share of the width, so the longest row still fits whole.
 * A module that is due shows it without a click.
 */
const props = defineProps<{ rows: CommanderVersionRow[]; nameOf: (row: CommanderVersionRow) => string }>();
const selected = defineModel<string>({ required: true });

const { t } = useI18n();

type Column = { row: CommanderVersionRow; inside: CommanderVersionRow[]; share: number };

const columns = computed<Column[]>(() => {
  const outside = props.rows.filter(({ module }) => module.bay === null);
  const total = outside.reduce((sum, { module }) => sum + moduleWidth(module.type), 0);
  return outside.map((row) => ({
    row,
    inside: props.rows.filter(({ module }) => module.bay?.uid === row.module.uid),
    share: (moduleWidth(row.module.type) / total) * 100,
  }));
});
const dueIn = ({ row, inside }: Column) => [row, ...inside].filter(({ due }) => due);

const frameClass = ['relative block w-full', inspectorFocusRingClass];
</script>

<template>
  <div
    class="mx-auto flex w-full max-w-[64rem]"
    role="group"
    :aria-label="t('commander.versions.tab.set')"
  >
    <div
      v-for="column in columns"
      :key="column.row.module.uid"
      class="gap-xxx-sm flex min-w-0 flex-col items-center"
      :style="{ width: `${column.share}%` }"
    >
      <!-- One line high also when it is empty, so the modules stand in one row. -->
      <span
        :class="planLabelClass"
        class="text-warning h-md flex justify-center whitespace-nowrap"
        aria-hidden="true"
      >
        {{ dueIn(column).length > 0 ? t('commander.versions.state.due') : '' }}
      </span>
      <div class="relative w-full">
        <button
          type="button"
          :class="frameClass"
          :aria-label="nameOf(column.row)"
          :aria-pressed="selected === column.row.module.uid"
          :data-commander-version="column.row.module.type"
          @click="selected = column.row.module.uid"
        >
          <CommanderModulePicture
            :type="column.row.module.type"
            :due="column.row.due === true"
          />
          <BaseFrameBrackets
            v-if="selected === column.row.module.uid"
            corners="all"
            :tone="column.row.due ? 'warning' : 'accent'"
          />
        </button>
        <button
          v-for="item in column.inside"
          :key="item.module.uid"
          type="button"
          :class="inspectorFocusRingClass"
          class="absolute inset-x-[8%]"
          :style="{ top: item.module.bay?.slot === 1 ? '0' : '50%' }"
          :aria-label="nameOf(item)"
          :aria-pressed="selected === item.module.uid"
          :data-commander-version="item.module.type"
          @click="selected = item.module.uid"
        >
          <CommanderModulePicture
            :type="item.module.type"
            :due="item.due === true"
          />
          <BaseFrameBrackets
            v-if="selected === item.module.uid"
            corners="all"
            :tone="item.due ? 'warning' : 'accent'"
          />
        </button>
      </div>
      <span
        v-for="item in dueIn(column)"
        :key="item.module.uid"
        class="text-body-sm text-warning flex justify-center whitespace-nowrap tabular-nums"
        aria-hidden="true"
      >
        {{ item.firmware }}
      </span>
    </div>
  </div>
</template>
