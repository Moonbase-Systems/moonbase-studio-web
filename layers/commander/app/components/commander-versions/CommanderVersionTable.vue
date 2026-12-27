<script setup lang="ts">
import { planLabelClass } from '../../../../studio/app/components/studio-plan/studio-plan-classes';
import { buildText, type CommanderVersionRow } from '../../application/commander-versions';
import { stateOf, stateTone } from './version-state';

/** Everything the device says about its programs, for a service. */
defineProps<{
  rows: CommanderVersionRow[];
  placeOf: (row: CommanderVersionRow) => string;
  extraOf: (row: CommanderVersionRow) => string | null;
}>();

const { t } = useI18n();
const NOTHING = '–';
const headings = computed(() => [
  t('commander.versions.module'),
  t('commander.versions.place.title'),
  t('commander.versions.version'),
  t('commander.versions.build'),
  t('commander.versions.board'),
  t('commander.versions.extraTitle'),
  t('commander.versions.state.title'),
]);
</script>

<template>
  <div class="overflow-x-auto">
    <table
      class="text-body-sm w-full border-collapse text-left tabular-nums"
      data-commander-version-table
    >
      <thead>
        <tr class="border-line border-b">
          <th
            v-for="heading in headings"
            :key="heading"
            scope="col"
            :class="planLabelClass"
            class="h-row pr-x-sm whitespace-nowrap font-normal"
          >
            {{ heading }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.module.uid"
          class="border-line h-control text-on-surface-dim [&>*]:pr-x-sm border-b [&>*]:whitespace-nowrap"
        >
          <th
            scope="row"
            class="font-normal"
            :class="row.due ? 'text-warning' : 'text-on-surface'"
          >
            {{ t(`commander.module.${row.module.type}`) }}
          </th>
          <td>{{ placeOf(row) }}</td>
          <td :class="row.due ? 'text-warning' : 'text-on-surface'">{{ row.firmware }}</td>
          <td>{{ row.version?.build ? buildText(row.version.build) : NOTHING }}</td>
          <td>{{ row.module.board > 0 ? `rev${row.module.board}` : NOTHING }}</td>
          <td>{{ extraOf(row) ?? NOTHING }}</td>
          <td :class="stateTone(row)">{{ t(`commander.versions.state.${stateOf(row)}`) }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
