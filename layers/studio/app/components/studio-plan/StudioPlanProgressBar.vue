<script setup lang="ts">
defineProps<{
  label: string;
  /** 0..100. */
  percent: number;
}>();
</script>

<template>
  <div
    role="progressbar"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="percent"
    :aria-label="label"
    class="gap-tiny flex"
  >
    <span
      v-for="i in 20"
      :key="i"
      aria-hidden="true"
      class="h-xxx-sm flex-1"
      :class="i <= Math.round(percent / 5) ? 'bg-accent' : 'bg-surface-container-high'"
    />
  </div>
</template>
