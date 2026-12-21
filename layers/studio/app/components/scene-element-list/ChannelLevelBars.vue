<script setup lang="ts">
import { useStudioAudioEngine } from '../../composables/useStudioAudioEngine';

const props = defineProps<{
  /** Mixer channel whose level the bars show. */
  channelId: string;
}>();

const LEVEL_SEGMENTS = 20;

const audioEngine = useStudioAudioEngine();

const levelSegments = computed(() => {
  const db = audioEngine.levels.channels[props.channelId]?.rmsDb ?? -60;
  const clamped = Math.min(0, Math.max(-60, db));
  const lit = Math.round(((clamped + 60) / 60) * LEVEL_SEGMENTS);
  return Array.from({ length: LEVEL_SEGMENTS }, (_, index) =>
    index < lit ? 'bg-accent' : 'bg-surface-container-high',
  );
});
</script>

<template>
  <span
    class="mt-x-tiny h-x-tiny pointer-events-none grid w-full grid-cols-[repeat(20,minmax(0,1fr))] gap-px"
    aria-hidden="true"
  >
    <span
      v-for="(segment, index) in levelSegments"
      :key="index"
      :class="segment"
    />
  </span>
</template>
