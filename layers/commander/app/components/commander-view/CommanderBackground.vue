<script setup lang="ts">
import { useCommanderAutoConnect } from '../../composables/useCommanderConnection';
import { useCommanderLive } from '../../composables/useCommanderLive';

/** The Commander steers Studio in every view. Draws nothing. */
useCommanderLive();
onMounted(useCommanderAutoConnect);
</script>

<template>
  <span hidden />
</template>
