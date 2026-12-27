<script setup lang="ts">
import { SCREEN_GRID } from '../../application/commander-screen';
import type { CommanderWidget } from '../../models/commander-profile.domain';

/** The widgets on the grid of the 7 inch screen, without the hand of the person. */
defineProps<{ widgets: readonly CommanderWidget[] }>();

const { t } = useI18n();

const place = ({ column, row, columns, rows }: CommanderWidget) => ({
  gridColumn: `${column + 1} / span ${columns}`,
  gridRow: `${row + 1} / span ${rows}`,
});
const grid = {
  gridTemplateColumns: `repeat(${SCREEN_GRID.columns}, minmax(0, 1fr))`,
  gridTemplateRows: `repeat(${SCREEN_GRID.rows}, minmax(0, 1fr))`,
};
</script>

<template>
  <span
    class="gap-x-tiny grid size-full"
    :style="grid"
  >
    <span
      v-for="(widget, index) in widgets"
      :key="index"
      class="border-line text-label p-tiny truncate border text-left font-mono uppercase tracking-normal"
      :style="place(widget)"
    >
      {{ t(`commander.widget.${widget.kind}`) }}
    </span>
  </span>
</template>
