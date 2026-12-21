<script setup lang="ts">
import StudioDirectorLog from './StudioDirectorLog.vue';
import StudioDirectorPanel from './StudioDirectorPanel.vue';
</script>

<template>
  <!-- Part K2 replaces the inside; `StudioDirectorLog` stays in the desk (part K4). -->
  <div
    class="gap-md flex flex-col"
    data-studio-director-deck
  >
    <StudioDirectorPanel />
    <StudioDirectorLog />
  </div>
</template>
