<script setup lang="ts">
const TONES = { accent: 'bg-accent', dim: 'bg-on-surface-dim', warning: 'bg-warning' } as const;

withDefaults(
  defineProps<{
    lit: number;
    total?: number;
    tone?: 'accent' | 'dim' | 'warning';
  }>(),
  { total: 10, tone: 'dim' },
);
</script>

<template>
  <span
    class="flex min-w-[6rem] flex-1 gap-[3px]"
    aria-hidden="true"
  >
    <span
      v-for="index in total"
      :key="index"
      class="h-[0.8rem] flex-1"
      :class="index <= lit ? TONES[tone] : 'bg-surface-container-high'"
    />
  </span>
</template>
