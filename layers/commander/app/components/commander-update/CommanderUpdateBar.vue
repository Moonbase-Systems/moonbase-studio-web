<script setup lang="ts">
/** The charge-style bar of Orbit, wide: segments, with a light that runs through the lit ones while something happens. */
const props = defineProps<{
  /** 0 to 1. */
  value: number;
  label: string;
  tone: 'accent' | 'warning';
  moving: boolean;
}>();

const SEGMENTS = 64;
const STEP = 10;
const GAP = 3;
const WIDTH = SEGMENTS * STEP - GAP;
const HEIGHT = 28;

const clipId = useId();
const lit = computed(() => Math.min(SEGMENTS, Math.floor(props.value * SEGMENTS + 0.001)));
</script>

<template>
  <div
    role="progressbar"
    :aria-label="label"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="Math.round(value * 100)"
    :class="tone === 'warning' ? 'text-warning' : 'text-accent'"
  >
    <svg
      :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
      preserveAspectRatio="none"
      class="h-row w-full"
      aria-hidden="true"
    >
      <clipPath :id="clipId">
        <rect
          v-for="index in lit"
          :key="index"
          :x="(index - 1) * STEP"
          y="0"
          :width="STEP - GAP"
          :height="HEIGHT"
        />
      </clipPath>
      <rect
        v-for="index in SEGMENTS"
        :key="index"
        :x="(index - 1) * STEP"
        y="0"
        :width="STEP - GAP"
        :height="HEIGHT"
        class="duration-medium transition-colors ease-out"
        :class="index <= lit ? 'fill-current' : 'fill-surface-container-high'"
      />
      <!-- The segment that is being filled now. -->
      <rect
        v-if="moving && lit < SEGMENTS"
        :x="lit * STEP"
        y="0"
        :width="STEP - GAP"
        :height="HEIGHT"
        class="head fill-current"
      />
      <g
        v-if="moving"
        :clip-path="`url(#${clipId})`"
      >
        <rect
          v-for="index in 3"
          :key="index"
          :x="-STEP * (index + 1)"
          y="0"
          :width="STEP - GAP"
          :height="HEIGHT"
          class="light fill-on-surface"
        />
      </g>
    </svg>
  </div>
</template>

<style scoped>
.light {
  animation: run 2.2s linear infinite;
}

.head {
  animation: breathe 1.1s ease-in-out infinite alternate;
}

@keyframes run {
  to {
    transform: translateX(680px);
  }
}

@keyframes breathe {
  from {
    opacity: 0.15;
  }

  to {
    opacity: 0.9;
  }
}

@media (prefers-reduced-motion: reduce) {
  .light {
    display: none;
  }

  .head {
    animation: none;
    opacity: 0.5;
  }
}
</style>
