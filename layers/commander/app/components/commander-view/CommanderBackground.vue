<script setup lang="ts">
import { useCommanderAutoConnect } from '../../composables/useCommanderConnection';
import { useCommanderLive } from '../../composables/useCommanderLive';
import { useCommanderStills } from '../../composables/useCommanderStills';
import { useCommanderTour } from '../../composables/useCommanderTour';
import { useCommanderUpdateStore } from '../../store/commander-update.store';

/** The Commander steers Studio in every view. Draws nothing. */
useCommanderLive();
useCommanderTour();
useCommanderStills();
// Hears an update that something else has started.
useCommanderUpdateStore();
onMounted(useCommanderAutoConnect);
</script>

<template>
  <span hidden />
</template>
