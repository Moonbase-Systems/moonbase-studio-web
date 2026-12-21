<script setup lang="ts">
import LandingLabel from '../landing-label/LandingLabel.vue';
import type { LandingNumberedListProps } from '.';

const props = defineProps<LandingNumberedListProps>();
</script>

<template>
  <ol class="border-line border-b">
    <li
      v-for="(item, index) in props.items"
      :key="item.title"
      class="gap-md border-line py-md flex border-t"
    >
      <LandingLabel class="pt-tiny">{{ String(index + 1).padStart(2, '0') }}</LandingLabel>
      <div>
        <p class="text-body-lg text-on-surface">{{ item.title }}</p>
        <p class="mt-tiny text-body-sm text-on-surface-dim">{{ item.text }}</p>
      </div>
    </li>
  </ol>
</template>
