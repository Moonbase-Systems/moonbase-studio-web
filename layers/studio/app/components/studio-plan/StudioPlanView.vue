<script setup lang="ts">
import { useStudioSessionStore } from '../../store/studio-session.store';

const { t } = useI18n();
const store = useStudioSessionStore();
</script>

<template>
  <div
    v-if="store.project"
    class="bg-surface text-on-surface px-md py-md min-w-0 overflow-hidden"
    data-studio-plan
  >
    <h2 class="text-title font-light">{{ t('studio.plan.title') }}</h2>
  </div>
</template>
