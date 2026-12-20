<script setup lang="ts">
import { INITIAL_DIRECTOR_STATE } from '../../application/director-bar-view';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';

const { t } = useI18n();
const bridge = useBridgeConnectionStore();

const badge = computed<{ state: 'live' | 'warning' | 'error'; label: string }>(() => {
  const director = bridge.director ?? INITIAL_DIRECTOR_STATE;
  if (director.failed === true) {
    return { state: 'error', label: t('studio.director.badge.failed') };
  }
  return director.mode === 'auto'
    ? { state: 'live', label: t('studio.director.badge.auto') }
    : { state: 'warning', label: t('studio.director.badge.manual') };
});
const title = computed(() => t('studio.director.badge.title', { mode: badge.value.label }));
</script>

<template>
  <BaseStatusBadge
    v-if="bridge.hasDirector"
    :state="badge.state"
    :label="badge.label"
    :title="title"
    :aria-description="title"
    class="hidden xl:inline-flex"
    live
  />
</template>
