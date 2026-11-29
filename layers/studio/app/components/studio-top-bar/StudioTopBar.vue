<script setup lang="ts">
import { AlertDialogAction, AlertDialogCancel, AlertDialogRoot, AlertDialogTrigger } from 'reka-ui';

import { programView } from '../../application/program-view';
import { type PendingStreamCommand, streamControls } from '../../application/stream-controls';
import { useStudioRecording } from '../../composables/useStudioRecording';
import { BRIDGE_CONTRACT } from '../../models/bridge/contract.generated';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../../store/bridge-project-sync.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { ProgramTally } from '../program-tally';
import StudioDialog from '../studio-dialog/StudioDialog.vue';
import ProjectDocumentActions from './ProjectDocumentActions.vue';

const { t } = useI18n();
const localePath = useLocalePath();
const recording = useStudioRecording();

const open = ref(false);
const bridge = useBridgeConnectionStore();
const projectSync = useBridgeProjectSyncStore();
const session = useStudioSessionStore();

/** What Bridge has on Program. Hidden without Bridge. */
const programBadge = computed(() => {
  const view = programView(bridge.state, session.project?.scenes ?? [], session.activeSceneId);
  switch (view.kind) {
    case 'standalone':
      return null;
    case 'not_loaded':
      return { state: 'offline' as const, label: t('studio.transport.programNotLoaded') };
    case 'empty':
      return { state: 'offline' as const, label: t('studio.transport.programEmpty') };
    default:
      return {
        state: view.onAir ? ('live' as const) : ('ok' as const),
        label: t('studio.transport.program', { scene: view.name ?? '—' }),
      };
  }
});

/** Stream command sent and not answered yet. The buttons wait; the state still comes from Bridge. */
const pendingStream = ref<PendingStreamCommand>(null);

const stream = computed(() =>
  streamControls({
    session: bridge.sessionState,
    rtmp: bridge.rtmpState,
    canPublish: bridge.canPublish,
    inSync: projectSync.inSync,
    pending: pendingStream.value,
  }),
);
const streamDisabled = computed(() => !stream.value.canStart);

const STREAM_COMMANDS = {
  start: 'stream.start',
  stop: 'stream.stop',
  pause: 'stream.pause',
  resume: 'stream.resume',
} as const;

async function sendStream(command: keyof typeof STREAM_COMMANDS) {
  if (pendingStream.value) {
    return;
  }
  pendingStream.value = command;
  const type = STREAM_COMMANDS[command];
  const result = await bridge.send(type, {});
  pendingStream.value = null;
  if (!result.ok) {
    console.warn(`[bridge] ${type} failed`, result.error);
  }
}

/** Seconds tick while the stream is up, for the time since RTMP went live. */
const now = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | null = null;
watch(
  () => stream.value.active,
  (active) => {
    if (active && !ticker) {
      ticker = setInterval(() => {
        now.value = Date.now();
      }, 1000);
    } else if (!active && ticker) {
      clearInterval(ticker);
      ticker = null;
    }
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  if (ticker) {
    clearInterval(ticker);
  }
});

const streamElapsed = computed(() => {
  const state = bridge.state;
  const since = state.status === 'connected' ? state.rtmp?.since : undefined;
  if (!since || stream.value.status !== 'live') {
    return '00:00:00';
  }
  const seconds = Math.max(0, Math.floor((now.value - Date.parse(since)) / 1000));
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
});

const bridgeBadgeState = computed(() => {
  switch (bridge.status) {
    case 'connected':
      if (projectSync.refusal) {
        return 'error' as const;
      }
      return projectSync.inSync || projectSync.state.local === null ? ('ok' as const) : ('idle' as const);
    case 'connecting':
    case 'handshaking':
      return 'idle' as const;
    case 'incompatible':
      return 'error' as const;
    default:
      return 'offline' as const;
  }
});

const bridgeBadgeTitle = computed(() => {
  const state = bridge.state;
  switch (state.status) {
    case 'connected': {
      const identity = t('studio.transport.bridgeStatus.connected', {
        version: state.hello.bridgeVersion,
        os: state.hello.os,
        arch: state.hello.arch,
      });
      const sync = syncText.value;
      return sync ? `${identity}. ${sync}` : identity;
    }
    case 'connecting':
    case 'handshaking':
      return t('studio.transport.bridgeStatus.connecting');
    case 'incompatible':
      return t('studio.transport.bridgeStatus.incompatible', {
        version: state.bridgeVersion,
        bridgeMajor: state.contract.major,
        studioMajor: BRIDGE_CONTRACT.major,
      });
    case 'offline':
      return t('studio.transport.bridgeStatus.offline');
    default:
      return t('studio.transport.bridgeStatus.stopped');
  }
});

/** What the tooltip says about the project Bridge executes. */
const syncText = computed(() => {
  const sync = projectSync.state;
  const refusal = sync.refused;
  if (refusal?.kind === 'invalid_project') {
    const path = refusal.details?.path;
    return t('studio.transport.sync.invalid', { path: typeof path === 'string' ? path : refusal.message });
  }
  if (refusal?.kind === 'unsupported_format') {
    return t('studio.transport.sync.unsupported', {
      format: refusal.formatVersion,
      supported: refusal.supported.join(', '),
    });
  }
  if (refusal?.kind === 'too_large') {
    return t('studio.transport.sync.tooLarge', { size: (refusal.bytes / 1024 / 1024).toFixed(1) });
  }
  if (sync.local === null) {
    return null;
  }
  if (projectSync.inSync) {
    return t('studio.transport.sync.synced', { revision: sync.bridge });
  }
  return sync.waitingForBridge ? t('studio.transport.sync.waiting') : t('studio.transport.sync.sending');
});

const elapsedLabel = computed(() => (stream.value.active ? streamElapsed.value : recording.elapsedLabel.value));

const transportState = computed(() => {
  if (stream.value.active) {
    return stream.value.transport;
  }
  if (recording.state.value === 'paused') {
    return 'paused' as const;
  }
  if (
    recording.state.value === 'recording' ||
    recording.state.value === 'preparing' ||
    recording.state.value === 'finalizing'
  ) {
    return 'live' as const;
  }
  return 'idle' as const;
});

const streamStatus = computed(() => {
  switch (stream.value.status) {
    case 'connecting':
      return t('studio.transport.statusConnecting');
    case 'live':
      return t('studio.transport.statusLive');
    case 'paused':
      return t('studio.transport.statusPaused');
    case 'error':
      return t('studio.transport.statusError');
    case 'stopping':
      return t('studio.transport.statusStopping');
    default:
      return t('studio.transport.statusIdle');
  }
});

const transportStatus = computed(() => {
  if (stream.value.active) {
    return bridge.isSimulated ? t('studio.transport.simulated', { status: streamStatus.value }) : streamStatus.value;
  }
  if (recording.state.value === 'error') {
    return t('studio.recording.error');
  }
  if (transportState.value === 'paused') {
    return t('studio.transport.statusPaused');
  }
  if (transportState.value === 'live') {
    return t('studio.transport.statusLive');
  }
  return t('studio.transport.statusIdle');
});

const transportLabels = computed(() => ({
  group: t('studio.transport.group'),
  status: transportStatus.value,
  pause: t('studio.transport.pause'),
  resume: t('studio.transport.resume'),
  stop: t('studio.transport.stop'),
  stream: t('studio.transport.stream'),
  record: t('studio.transport.record'),
}));

function onTransportStart(mode: 'stream' | 'record') {
  if (mode === 'record') {
    void recording.start();
    return;
  }
  if (stream.value.canStart) {
    void sendStream('start');
  }
}

function onTransportPause() {
  if (!stream.value.active) {
    recording.pause();
  } else if (stream.value.canPause) {
    void sendStream('pause');
  }
}

function onTransportResume() {
  if (!stream.value.active) {
    recording.resume();
  } else if (stream.value.canResume) {
    void sendStream('resume');
  }
}

function onTransportStop() {
  if (!stream.value.active) {
    recording.stop();
  } else if (stream.value.canStop) {
    void sendStream('stop');
  }
}

async function leaveToHome() {
  await navigateTo(localePath('/'));
}
</script>

<template>
  <header class="border-line bg-surface px-md h-bar gap-xx-lg flex shrink-0 items-center border-b">
    <AlertDialogRoot v-model:open="open">
      <AlertDialogTrigger as-child>
        <button
          type="button"
          class="text-brand-logo text-accent hover:text-accent-dim focus-visible:ring-accent focus-visible:ring-offset-surface font-brand outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
        >
          MoonBase
        </button>
      </AlertDialogTrigger>

      <StudioDialog
        :title="t('studio.exitConfirm.title')"
        :description="t('studio.exitConfirm.message')"
      >
        <template #actions>
          <AlertDialogAction as-child>
            <BaseTextButton
              :text="t('studio.exitConfirm.yes')"
              class="text-accent"
              @click="leaveToHome"
            />
          </AlertDialogAction>
          <AlertDialogCancel as-child>
            <BaseTextButton :text="t('studio.exitConfirm.no')" />
          </AlertDialogCancel>
        </template>
      </StudioDialog>
    </AlertDialogRoot>

    <ProjectDocumentActions>
      <template #trailing>
        <BaseTransportControl
          :state="transportState"
          :time="elapsedLabel"
          :stream-disabled="streamDisabled"
          :labels="transportLabels"
          :disabled="stream.active && pendingStream !== null"
          @start="onTransportStart"
          @pause="onTransportPause"
          @resume="onTransportResume"
          @stop="onTransportStop"
        />
        <span
          class="bg-line h-xx-lg w-px shrink-0"
          aria-hidden="true"
        />
        <div class="gap-md flex shrink-0 items-center">
          <ProgramTally
            v-if="programBadge?.state === 'live' || programBadge?.state === 'ok'"
            variant="inline"
            :label="programBadge.label"
            :on-air="programBadge.state === 'live'"
            role="status"
          />
          <BaseStatusBadge
            v-else-if="programBadge"
            :state="programBadge.state"
            :label="programBadge.label"
            live
          />
          <BaseStatusBadge
            :state="bridgeBadgeState"
            :label="t('studio.transport.bridge')"
            :title="bridgeBadgeTitle"
            :aria-description="bridgeBadgeTitle"
            live
          />
          <BaseStatusBadge
            state="offline"
            :label="t('studio.transport.controller')"
          />
        </div>
        <span
          class="bg-line h-xx-lg w-px shrink-0"
          aria-hidden="true"
        />
      </template>
    </ProjectDocumentActions>
  </header>
</template>
