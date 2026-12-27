<script setup lang="ts">
import {
  CommanderBackground,
  CommanderStatus,
  CommanderView,
} from '../../layers/commander/app/components/commander-view';

definePageMeta({
  layout: 'studio',
  title: 'nav.studio',
});
</script>

<template>
  <StudioWorkspace>
    <template #controller-status>
      <CommanderStatus />
    </template>
    <template #controller>
      <CommanderView />
    </template>
    <template #background>
      <ClientOnly>
        <CommanderBackground />
      </ClientOnly>
    </template>
  </StudioWorkspace>
</template>
