<script setup lang="ts">
import { INITIAL_DIRECTOR_STATE } from '../../application/director-bar-view';
import { useDirector } from '../../composables/useDirector';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';

const { t } = useI18n();
const bridge = useBridgeConnectionStore();
const { pending, setMode } = useDirector();

const director = computed(() => bridge.director ?? INITIAL_DIRECTOR_STATE);
const paused = computed(
  () => director.value.failed !== true && director.value.mode === 'auto' && director.value.paused === true,
);

const badge = computed<{ state: 'live' | 'warning' | 'error'; label: string }>(() => {
  if (director.value.failed === true) {
    return { state: 'error', label: t('studio.director.badge.failed') };
  }
  if (paused.value) {
    return { state: 'warning', label: t('studio.director.badge.paused') };
  }
  return director.value.mode === 'auto'
    ? { state: 'live', label: t('studio.director.badge.auto') }
    : { state: 'warning', label: t('studio.director.badge.manual') };
});
const title = computed(() => t('studio.director.badge.title', { mode: badge.value.label }));
</script>

<template>
  <template v-if="bridge.hasDirector">
    <BaseStatusBadge
      :state="badge.state"
      :label="badge.label"
      :title="title"
      :aria-description="title"
      class="hidden xl:inline-flex"
      live
    />
    <BaseTextButton
      v-if="paused"
      :text="t('studio.director.resume')"
      :title="`${t('studio.director.badge.pausedTitle')} ${t('studio.director.resumeTitle')}`"
      :disabled="pending !== null"
      data-director-resume
      @click="setMode('auto')"
    />
  </template>
</template>
