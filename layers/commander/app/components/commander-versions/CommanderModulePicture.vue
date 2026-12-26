<script lang="ts">
import type { CommanderModule } from '../../models/commander-device.domain';

/** Width and depth of the real modules, in the same unit. */
const SIZES: Record<CommanderModule['type'], readonly [number, number]> = {
  core: [167, 198],
  bay: [113, 198],
  deck: [94, 99],
  'encoder-deck': [94, 99],
  'strip-master': [50, 198],
  'strip-channel': [33, 198],
  unknown: [50, 198],
};

export const moduleWidth = (type: CommanderModule['type']): number => SIZES[type][0];
</script>

<script setup lang="ts">
/** One module from above, drawn with lines. It fills the width it gets. */
const props = defineProps<{ type: CommanderModule['type']; due: boolean }>();

const size = computed(() => SIZES[props.type]);
const isStrip = computed(() => props.type === 'strip-master' || props.type === 'strip-channel');
const middle = computed(() => size.value[0] / 2);
</script>

<template>
  <svg
    :viewBox="`0 0 ${size[0]} ${size[1]}`"
    class="block h-auto w-full fill-none"
    :class="due ? 'stroke-warning' : 'stroke-on-surface-dim'"
    aria-hidden="true"
  >
    <rect
      x="1"
      y="1"
      :width="size[0] - 2"
      :height="size[1] - 2"
      vector-effect="non-scaling-stroke"
      :fill-opacity="due ? 0.16 : 1"
      :class="due ? 'fill-warning' : type === 'bay' ? '' : 'fill-surface-container'"
    />
    <template v-if="type === 'core'">
      <rect
        v-for="key in 6"
        :key="key"
        :x="10 + (key - 1) * 25"
        y="14"
        width="21"
        height="21"
        vector-effect="non-scaling-stroke"
      />
      <rect
        x="10"
        y="46"
        width="146"
        height="92"
        vector-effect="non-scaling-stroke"
      />
      <rect
        v-for="key in 2"
        :key="`side-${key}`"
        :x="110 + (key - 1) * 25"
        y="152"
        width="21"
        height="21"
        vector-effect="non-scaling-stroke"
      />
    </template>
    <template v-else-if="isStrip">
      <circle
        :cx="middle"
        cy="30"
        r="10"
        vector-effect="non-scaling-stroke"
      />
      <path
        :d="`M${middle} 62v116`"
        vector-effect="non-scaling-stroke"
      />
      <rect
        :x="middle - 8"
        y="112"
        width="16"
        height="24"
        vector-effect="non-scaling-stroke"
        class="fill-surface-container"
      />
    </template>
    <template v-else-if="type === 'deck'">
      <rect
        v-for="key in 9"
        :key="key"
        :x="9 + ((key - 1) % 3) * 27"
        :y="11 + Math.floor((key - 1) / 3) * 27"
        width="22"
        height="22"
        vector-effect="non-scaling-stroke"
      />
    </template>
    <template v-else-if="type === 'encoder-deck'">
      <circle
        v-for="knob in 4"
        :key="knob"
        :cx="27 + ((knob - 1) % 2) * 40"
        :cy="20 + Math.floor((knob - 1) / 2) * 27"
        r="10"
        vector-effect="non-scaling-stroke"
      />
      <rect
        v-for="key in 3"
        :key="`key-${key}`"
        :x="9 + (key - 1) * 27"
        y="67"
        width="22"
        height="22"
        vector-effect="non-scaling-stroke"
      />
    </template>
  </svg>
</template>
