<script setup lang="ts">
withDefaults(
  defineProps<{
    lit: number;
    total?: number;
    tone?: 'accent' | 'dim';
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
      :class="index <= lit ? (tone === 'accent' ? 'bg-accent' : 'bg-on-surface-dim') : 'bg-surface-container-high'"
    />
  </span>
</template>
