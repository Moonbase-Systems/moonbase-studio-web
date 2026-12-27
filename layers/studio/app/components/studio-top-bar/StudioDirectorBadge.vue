<script setup lang="ts">
import { INITIAL_DIRECTOR_STATE } from '../../application/director-bar-view';
import { findPlugin } from '../../application/director-plugins-view';
import { useDirector } from '../../composables/useDirector';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';

const { t } = useI18n();
const bridge = useBridgeConnectionStore();
const store = useStudioSessionStore();
const { pending, setMode } = useDirector();

const director = computed(() => bridge.director ?? INITIAL_DIRECTOR_STATE);
/** The director of the open project; the badge says nothing without one. */
const pluginId = computed(() => store.project?.settings.director?.plugin ?? null);
const failed = computed(
  () => director.value.failed === true || findPlugin(bridge.directorPlugins, pluginId.value)?.state === 'failed',
);
const missing = computed(() => bridge.directorPlugins !== null && !findPlugin(bridge.directorPlugins, pluginId.value));
const paused = computed(() => !failed.value && director.value.mode === 'auto' && director.value.paused === true);

const badge = computed<{ state: 'live' | 'warning' | 'error'; label: string }>(() => {
  if (failed.value) {
    return { state: 'error', label: t('studio.director.badge.failed') };
  }
  if (missing.value) {
    return { state: 'warning', label: t('studio.director.badge.missing') };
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
  <template v-if="bridge.hasDirectorPlugins && (pluginId !== null || director.mode === 'auto')">
    <BaseStatusBadge
      :state="badge.state"
      :label="badge.label"
      :title="title"
      :aria-description="title"
      :class="paused ? 'hidden min-[1800px]:inline-flex' : 'hidden xl:inline-flex'"
      live
    />
    <!-- Paused, the button beside it needs the room: one short word below the widest screens. -->
    <BaseStatusBadge
      v-if="paused"
      :state="badge.state"
      :label="t('studio.director.badge.pausedShort')"
      :title="title"
      :aria-description="title"
      class="hidden xl:inline-flex min-[1800px]:hidden"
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
