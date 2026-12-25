<script setup lang="ts">
import { useCommanderAutoConnect } from '../../composables/useCommanderConnection';
import { useCommanderLive } from '../../composables/useCommanderLive';
import { useCommanderStills } from '../../composables/useCommanderStills';

/** The Commander steers Studio in every view. Draws nothing. */
useCommanderLive();
useCommanderStills();
onMounted(useCommanderAutoConnect);
</script>

<template>
  <span hidden />
</template>
