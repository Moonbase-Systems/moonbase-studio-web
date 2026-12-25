<script setup lang="ts">
import type { CommanderModule } from '../../models/commander-device.domain';
import type { CommanderUpdateStep } from '../../models/commander-update.domain';

/** One module as an outline that fills from the bottom while its firmware is written. */
const props = defineProps<{
  module: CommanderModule;
  /** `null`: this update leaves it alone. */
  step: CommanderUpdateStep | null;
}>();

/** Columns and rows of the grid inside, close to the shape of the real module. */
const SHAPES: Partial<Record<CommanderModule['type'], [number, number]>> = {
  core: [16, 11],
  deck: [8, 7],
  'encoder-deck': [8, 7],
};
const STRIP: [number, number] = [4, 14];
const STEP = 8;
const CELL = 5;
const SCALE = 1.7;

const shape = computed(() => SHAPES[props.module.type] ?? STRIP);
const width = computed(() => shape.value[0] * STEP + CELL);
const height = computed(() => shape.value[1] * STEP + CELL);

const state = computed(() => props.step?.state ?? null);
const active = computed(() => state.value === 'writing' || state.value === 'restarting');
const cells = computed(() => {
  const [columns, rows] = shape.value;
  const total = columns * rows;
  const full = state.value === 'done' || state.value === 'restarting';
  const lit = full ? total : state.value === 'writing' ? Math.round(((props.step?.percent ?? 0) / 100) * total) : 0;
  return Array.from({ length: total }, (_, index) => ({
    index,
    x: STEP / 2 + CELL / 2 + (index % columns) * STEP - 1,
    y: height.value - STEP - Math.floor(index / columns) * STEP,
    lit: index < lit,
  }));
});
const bad = computed(() => state.value === 'failed' || state.value === 'rolled-back');
</script>

<template>
  <svg
    :viewBox="`0 0 ${width} ${height}`"
    :width="width * SCALE"
    :height="height * SCALE"
    class="shrink-0"
    :class="bad ? 'text-warning' : 'text-accent'"
    aria-hidden="true"
    :data-commander-update-module="module.type"
    :data-state="state"
  >
    <rect
      x="0.5"
      y="0.5"
      :width="width - 1"
      :height="height - 1"
      fill="none"
      class="duration-medium transition-colors"
      :class="active || bad ? 'stroke-current' : 'stroke-line'"
    />
    <g :class="{ done: state === 'done', restarting: state === 'restarting' }">
      <rect
        v-for="cell in cells"
        :key="cell.index"
        :x="cell.x"
        :y="cell.y"
        :width="CELL"
        :height="CELL"
        class="duration-short transition-colors"
        :class="cell.lit ? 'fill-current' : step ? 'fill-surface-container-high' : 'fill-transparent'"
      />
    </g>
    <rect
      v-if="state === 'writing'"
      x="1"
      :y="height"
      :width="width - 2"
      height="2"
      class="scan fill-on-surface"
    />
    <path
      v-if="bad"
      :d="`M${width / 2 - 7} ${height / 2 - 7}l14 14m0 -14l-14 14`"
      class="stroke-current"
      stroke-width="2"
    />
  </svg>
</template>

<style scoped>
.scan {
  animation: scan 1.6s ease-in-out infinite;
}

.restarting {
  animation: blink 0.7s steps(2, jump-none) infinite alternate;
}

.done {
  animation: arrive 0.6s ease-out;
}

@keyframes scan {
  to {
    transform: translateY(-120px);
  }
}

@keyframes blink {
  from {
    opacity: 1;
  }

  to {
    opacity: 0.25;
  }
}

@keyframes arrive {
  0% {
    opacity: 0;
  }

  40% {
    opacity: 1;
  }

  70% {
    opacity: 0.4;
  }
}

@media (prefers-reduced-motion: reduce) {
  .scan {
    display: none;
  }

  .restarting,
  .done {
    animation: none;
  }
}
</style>
