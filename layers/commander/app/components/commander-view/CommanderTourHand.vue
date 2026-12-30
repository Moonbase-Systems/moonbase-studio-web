<script setup lang="ts">
import { useTourStore } from '../../../../tour/app/store/tour.store';
import { mappingOfTourStep } from '../../application/commander-tour-profile';
import { useCommanderConnection } from '../../composables/useCommanderConnection';
import { useCommanderProfileStore } from '../../store/commander-profile.store';
import CommanderTryControl from './CommanderTryControl.vue';

/** The hand on the virtual set in the card of a tour step, with the one control the step is about. */
const tours = useTourStore();
const profiles = useCommanderProfileStore();
const { virtualDevice } = useCommanderConnection();

const control = computed(() => mappingOfTourStep(profiles.saved, tours.step?.waitFor)?.control);
</script>

<template>
  <CommanderTryControl
    v-if="virtualDevice && control"
    :device="virtualDevice"
    :control="control"
  />
</template>
