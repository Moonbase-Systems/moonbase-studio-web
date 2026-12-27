<script lang="ts">
import bay from '../../assets/modules/bay.png';
import core from '../../assets/modules/core.png';
import deck from '../../assets/modules/deck.png';
import encoderDeck from '../../assets/modules/encoder-deck.png';
import stripChannel from '../../assets/modules/strip-channel.png';
import stripMaster from '../../assets/modules/strip-master.png';
import type { CommanderModule } from '../../models/commander-device.domain';

/** Width and depth of the renders in pixels. All have the same scale. */
const SIZES: Record<CommanderModule['type'], readonly [number, number]> = {
  core: [399, 472],
  bay: [269, 472],
  deck: [225, 235],
  'encoder-deck': [225, 235],
  'strip-master': [119, 472],
  'strip-channel': [79, 472],
  unknown: [119, 472],
};

const PICTURES: Partial<Record<CommanderModule['type'], string>> = {
  core,
  bay,
  deck,
  'encoder-deck': encoderDeck,
  'strip-master': stripMaster,
  'strip-channel': stripChannel,
};

export const moduleWidth = (type: CommanderModule['type']): number => SIZES[type][0];
</script>

<script setup lang="ts">
/** One module from above. It fills the width it gets. */
const props = defineProps<{ type: CommanderModule['type']; due: boolean }>();

const size = computed(() => SIZES[props.type]);
</script>

<template>
  <span class="relative block">
    <img
      v-if="PICTURES[type]"
      :src="PICTURES[type]"
      :width="size[0]"
      :height="size[1]"
      alt=""
      class="block h-auto w-full"
    />
    <!-- A module newer than this Studio has no picture yet. -->
    <svg
      v-else
      :viewBox="`0 0 ${size[0]} ${size[1]}`"
      class="border-line block h-auto w-full border border-dashed"
      aria-hidden="true"
    />
    <span
      v-if="due"
      class="border-warning bg-warning/15 absolute inset-0 border"
    />
  </span>
</template>
