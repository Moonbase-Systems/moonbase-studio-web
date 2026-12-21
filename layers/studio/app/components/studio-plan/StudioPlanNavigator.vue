<script setup lang="ts">
import type { StudioPlanProjection } from '../../application/studio-plan-layout';

// The contract for part K5: the current view in, a changed view out.
defineProps<{ view: StudioPlanProjection }>();
defineEmits<{ 'update:view': [view: StudioPlanProjection] }>();
</script>

<template>
  <!-- Filled by part K5: the view direction gizmo and Reset. Talks to the renderer through `StudioPlanCanvas` only. -->
  <div
    data-studio-plan-navigator
    class="hidden"
  />
</template>
