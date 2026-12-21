<script setup lang="ts">
import { AlertDialogAction, AlertDialogCancel, AlertDialogRoot, AlertDialogTrigger } from 'reka-ui';

import { PUBLIC_SITE_URL } from '#layers/core/app/constants/public-site';

import { bridgeNeedsUpdate as bridgeUpdateOffered } from '../../application/bridge-download';
import { isBridgeOutdated } from '../../application/bridge-version';
import { type PendingStreamCommand, streamControls } from '../../application/stream-controls';
import { rtmpFailure } from '../../application/stream-errors';
import { streamSettingsIssue } from '../../application/stream-settings';
import { useBridgeRecording } from '../../composables/useBridgeRecording';
import { useBridgeRelease } from '../../composables/useBridgeRelease';
import { useStudioRecording } from '../../composables/useStudioRecording';
import { BRIDGE_CONTRACT } from '../../models/bridge/contract.generated';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../../store/bridge-project-sync.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import StudioDialog from '../studio-dialog/StudioDialog.vue';
import ProjectDocumentActions from './ProjectDocumentActions.vue';
import StudioBridgeDownloadLink from './StudioBridgeDownloadLink.vue';
import StudioBridgeRecording from './StudioBridgeRecording.vue';
import StudioDirectorBadge from './StudioDirectorBadge.vue';
import StudioViewSwitch from './StudioViewSwitch.vue';

const { t } = useI18n();
const recording = useStudioRecording();
const bridgeRecording = useBridgeRecording();

const open = ref(false);
const bridge = useBridgeConnectionStore();
const projectSync = useBridgeProjectSyncStore();
const studio = useStudioSessionStore();

/** Why the document cannot stream yet, by the same rule Bridge applies to `stream.start`. */
const streamIssue = computed(() => streamSettingsIssue(studio.project?.settings.output));

/** Stream command sent and not answered yet. The buttons wait; the state still comes from Bridge. */
const pendingStream = ref<PendingStreamCommand>(null);

const stream = computed(() =>
  streamControls({
    session: bridge.sessionState,
    rtmp: bridge.rtmpState,
    canPublish: bridge.canPublish,
    inSync: projectSync.inSync,
    configured: streamIssue.value === null,
    pending: pendingStream.value,
  }),
);
const streamDisabled = computed(() => !stream.value.canStart);

const STREAM_COMMANDS = {
  start: 'stream.start',
  stop: 'stream.stop',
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
      if (projectSync.refusal || projectSync.foreign) {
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

const { release: bridgeRelease, load: loadBridgeRelease } = useBridgeRelease();
onMounted(() => {
  void loadBridgeRelease();
});

/** The Bridge that runs (or answered) is older than the newest release. */
const bridgeOutdated = computed(
  () =>
    (bridge.status === 'connected' || bridge.status === 'incompatible') &&
    isBridgeOutdated(bridge.bridgeVersion, bridgeRelease.value?.version ?? null),
);

const bridgeNeedsUpdate = computed(() =>
  bridgeUpdateOffered({
    status: bridge.status,
    contractMajor: bridge.state.status === 'incompatible' ? bridge.state.contract.major : null,
    studioMajor: BRIDGE_CONTRACT.major,
    outdated: bridgeOutdated.value,
    refusedFormat: projectSync.state.refused?.kind === 'unsupported_format',
  }),
);

const newerBridgeText = computed(() =>
  bridgeOutdated.value && bridgeRelease.value
    ? t('studio.bridgeDownload.newer', { version: bridgeRelease.value.version })
    : null,
);

const bridgeBadgeTitle = computed(() => {
  const state = bridge.state;
  switch (state.status) {
    case 'connected': {
      const identity = t('studio.transport.bridgeStatus.connected', {
        version: state.hello.bridgeVersion,
        os: state.hello.os,
        arch: state.hello.arch,
      });
      const parts = [identity, syncText.value, streamHint.value, newerBridgeText.value]
        .filter((part): part is string => Boolean(part))
        .map((part) => part.replace(/\.$/, ''));
      return `${parts.join('. ')}${newerBridgeText.value ? '.' : ''}`;
    }
    case 'connecting':
    case 'handshaking':
      return t('studio.transport.bridgeStatus.connecting');
    case 'incompatible':
      return [
        t('studio.transport.bridgeStatus.incompatible', {
          version: state.bridgeVersion,
          bridgeMajor: state.contract.major,
          studioMajor: BRIDGE_CONTRACT.major,
        }),
        newerBridgeText.value,
      ]
        .filter(Boolean)
        .join(' ');
    case 'offline':
      return t('studio.transport.bridgeStatus.offline');
    default:
      return t('studio.transport.bridgeStatus.stopped');
  }
});

/** What the tooltip says about the project Bridge executes. */
const syncText = computed(() => {
  const foreign = projectSync.foreign;
  if (foreign) {
    // A stream names the wait first. Without one, the file Bridge writes is the reason.
    const key = stream.value.active ? 'foreign' : 'foreignRecording';
    return t(`studio.transport.sync.${key}`, { name: foreign.name ?? foreign.id });
  }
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

/** Tells the operator what keeps Stream off while Bridge could publish. */
const streamHint = computed(() => {
  if (!bridge.canPublish || bridge.sessionState !== 'ready' || !streamIssue.value) {
    return null;
  }
  return streamIssue.value === 'bad_scheme' ? t('studio.transport.badAddress') : t('studio.transport.notConfigured');
});

/** The reason Bridge gave for the RTMP error. */
const rtmpErrorText = computed(() => {
  const state = bridge.state;
  const failure = rtmpFailure(state.status === 'connected' ? state.rtmp?.error : null);
  if (!failure) {
    return null;
  }
  return t(`studio.transport.rtmpError.${failure.reason}`, { encoder: failure.encoder ?? '?' });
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
      return rtmpErrorText.value
        ? `${t('studio.transport.statusError')}: ${rtmpErrorText.value}`
        : t('studio.transport.statusError');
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

/**
 * Record belongs to Bridge: it writes Program to a file, not the scene edited here. The button
 * says so, and the tooltip tells the rest.
 */
const recordsProgram = bridgeRecording.recordsProgram;
const recordHint = computed(() => (recordsProgram.value ? t('studio.bridgeRecording.hint') : undefined));
const recordDisabled = bridgeRecording.recordDisabled;

const transportLabels = computed(() => ({
  group: t('studio.transport.group'),
  status: transportStatus.value,
  pause: t('studio.transport.pause'),
  resume: t('studio.transport.resume'),
  stop: t('studio.transport.stop'),
  stream: t('studio.transport.stream'),
  record: recordsProgram.value ? t('studio.bridgeRecording.record') : t('studio.transport.record'),
}));

function onTransportStart(mode: 'stream' | 'record') {
  if (mode === 'record') {
    bridgeRecording.record(() => void recording.start());
    return;
  }
  if (stream.value.canStart) {
    void sendStream('start');
  }
}

/** Only recording pauses. The stream has no pause (see `stream-controls.ts`). */
function onTransportPause() {
  if (!stream.value.active) {
    recording.pause();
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

/** The public site is another app: leaving drops the project held in memory. */
const exitMessage = computed(() =>
  studio.isDirty ? t('studio.exitConfirm.messageUnsaved') : t('studio.exitConfirm.message'),
);

async function leaveToPublicSite() {
  await navigateTo(PUBLIC_SITE_URL, { external: true });
}
</script>

<template>
  <header class="border-line bg-surface px-md h-bar gap-xx-lg flex shrink-0 items-center border-b">
    <AlertDialogRoot v-model:open="open">
      <AlertDialogTrigger as-child>
        <button
          type="button"
          class="text-on-surface hover:text-accent focus-visible:ring-accent focus-visible:ring-offset-surface outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
        >
          <BrandLogo :label="t('nav.logo')" />
        </button>
      </AlertDialogTrigger>

      <StudioDialog
        :title="t('studio.exitConfirm.title')"
        :description="exitMessage"
      >
        <template #actions>
          <AlertDialogAction as-child>
            <BaseTextButton
              :text="t('studio.exitConfirm.yes')"
              class="text-accent"
              @click="leaveToPublicSite"
            />
          </AlertDialogAction>
          <AlertDialogCancel as-child>
            <BaseTextButton :text="t('studio.exitConfirm.no')" />
          </AlertDialogCancel>
        </template>
      </StudioDialog>
    </AlertDialogRoot>

    <ProjectDocumentActions>
      <template #leading>
        <StudioViewSwitch />
      </template>
      <template #trailing>
        <BaseTransportControl
          :state="transportState"
          :time="elapsedLabel"
          :stream-disabled="streamDisabled"
          :record-disabled="recordDisabled"
          :title="recordHint"
          :aria-description="recordHint"
          :pausable="!stream.active"
          :labels="transportLabels"
          :disabled="stream.active && pendingStream !== null"
          @start="onTransportStart"
          @pause="onTransportPause"
          @resume="onTransportResume"
          @stop="onTransportStop"
        />
        <StudioBridgeRecording />
        <span
          class="bg-line h-xx-lg w-px shrink-0"
          aria-hidden="true"
        />
        <div class="gap-md flex shrink-0 items-center">
          <BaseStatusBadge
            :state="bridgeBadgeState"
            :label="t('studio.transport.bridge')"
            :title="bridgeBadgeTitle"
            :aria-description="bridgeBadgeTitle"
            live
          />
          <StudioBridgeDownloadLink
            v-if="bridgeNeedsUpdate"
            variant="update"
          />
          <StudioDirectorBadge />
          <BaseStatusBadge
            state="offline"
            :label="t('studio.transport.controller')"
            class="hidden xl:inline-flex"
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
