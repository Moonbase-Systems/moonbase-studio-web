<script setup lang="ts">
import { useCommanderAutoConnect } from '../../composables/useCommanderConnection';
import { useCommanderLive } from '../../composables/useCommanderLive';
import { useCommanderProject } from '../../composables/useCommanderProject';
import { useCommanderStills } from '../../composables/useCommanderStills';
import { useCommanderStudio } from '../../composables/useCommanderStudio';
import { useCommanderStudioTour } from '../../composables/useCommanderStudioTour';
import { useCommanderTour } from '../../composables/useCommanderTour';
import { useCommanderUpdateStore } from '../../store/commander-update.store';

/** The Commander steers Studio in every view. Draws nothing. */
const studio = useCommanderStudio();
useCommanderLive(studio, useCommanderStudioTour(studio).ran);
useCommanderTour();
useCommanderProject();
useCommanderStills();
// Hears an update that something else has started.
useCommanderUpdateStore();
onMounted(useCommanderAutoConnect);
</script>

<template>
  <span hidden />
</template>
