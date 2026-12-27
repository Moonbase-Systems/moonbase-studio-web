<script setup lang="ts">
import { useStudioSessionStore } from '../../../../studio/app/store/studio-session.store';
import { useCommanderConnection } from '../../composables/useCommanderConnection';
import { needsAttention } from '../../models/commander-device.domain';
import { useCommanderStore } from '../../store/commander.store';

const { t } = useI18n();
const commander = useCommanderStore();
const studio = useStudioSessionStore();
const { virtualDevice } = useCommanderConnection();

const badge = computed<{ state: 'offline' | 'idle' | 'live' | 'warning' | 'info'; word: string }>(() => {
  switch (commander.status) {
    case 'connected':
      if (commander.device && needsAttention(commander.device)) {
        return { state: 'warning', word: t('commander.status.attention') };
      }
      return virtualDevice.value
        ? { state: 'info', word: t('commander.status.virtual') }
        : { state: 'live', word: t('commander.status.connected') };
    case 'connecting':
      return { state: 'idle', word: t('commander.status.connecting') };
    case 'incompatible':
      return { state: 'warning', word: t('commander.status.incompatible') };
    case 'failed':
      return { state: 'warning', word: t('commander.status.failed') };
    default:
      return { state: 'offline', word: t('commander.status.offline') };
  }
});
const title = computed(() => t('commander.status.title', { state: badge.value.word }));
</script>

<template>
  <button
    type="button"
    class="focus-visible:ring-accent hidden outline-none focus-visible:ring-2"
    :class="badge.state === 'warning' ? 'xl:inline-flex' : 'min-[1800px]:inline-flex'"
    :title="title"
    :aria-label="title"
    :disabled="!studio.project"
    data-commander-status
    @click="studio.setWorkspaceView('controller')"
  >
    <BaseStatusBadge
      :state="badge.state"
      :label="t('commander.title')"
    />
  </button>
</template>
