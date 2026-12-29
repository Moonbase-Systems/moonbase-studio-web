<script setup lang="ts">
import { audibleChannels } from '../../application/audio-meters';
import { bridgeAudioIssue } from '../../application/bridge-audio-source';
import { BRIDGE_OVERLAY_ISSUE_NOTES } from '../../application/bridge-overlay-port';
import { filmPlaysOnlyInBrowser } from '../../application/film-control';
import { bridgeLacksVisualAudio } from '../../application/visual-sound';
import { useStudioAudioEngine } from '../../composables/useStudioAudioEngine';
import { useStudioOverlayPlayback } from '../../composables/useStudioOverlayPlayback';
import { FADER_DB_MAX, FADER_DB_MIN, normalizeLevelDb } from '../../models/audio.domain';
import { isVisualSoundSource } from '../../models/source.domain';
import { filmTransport } from '../../playback/film-transport';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { inspectorToggleClass } from '../properties-inspector/inspector-control-classes';

/** How long a film must play only in the browser before the note says so. */
const FILM_NOTE_DELAY_MS = 1500;

const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();
const audioEngine = useStudioAudioEngine();
const overlayPlayback = useStudioOverlayPlayback();
const { t } = useI18n();

/** Bridge's meters show what is on Program, so the row follows the Program scene, not the editor's. */
const shownChannels = computed(() => {
  const project = store.project;
  if (!project) {
    return [];
  }
  const sceneId = audioEngine.levels.origin === 'bridge' ? bridge.programSceneId : store.activeSceneId;
  return audibleChannels(project, sceneId);
});

const audioChannels = computed(() =>
  shownChannels.value.map((channel) => {
    const reading = audioEngine.levels.channels[channel.id];
    const db = reading?.rmsDb ?? -60;
    return {
      id: channel.id,
      label: channel.name,
      value: normalizeLevelDb(db),
      peak: normalizeLevelDb(reading?.peakDb ?? -60),
      readout: String(Math.round(db)),
      faderDb: channel.faderDb,
      muted: channel.muted,
    };
  }),
);

function setFader(channelId: string, raw: string) {
  const value = Number(raw);
  if (Number.isFinite(value)) {
    store.updateAudioChannel(channelId, { faderDb: Math.min(FADER_DB_MAX, Math.max(FADER_DB_MIN, value)) });
  }
}

function toggleMute(channelId: string, muted: boolean) {
  store.updateAudioChannel(channelId, { muted: !muted });
}

const masterMeter = computed(() => {
  const reading = audioEngine.levels.master;
  const db = reading.rmsDb;
  return {
    value: normalizeLevelDb(db),
    peak: normalizeLevelDb(reading.peakDb),
    readout: String(Math.round(db)),
  };
});

const overlayMeter = computed(() => {
  const reading = audioEngine.levels.overlay;
  const db = reading.rmsDb;
  return {
    value: normalizeLevelDb(db),
    peak: normalizeLevelDb(reading.peakDb),
    readout: String(Math.round(db)),
  };
});

/**
 * After Play the canvas starts at once and Bridge a moment later. Only a film that stays without
 * Bridge is worth a note.
 */
const filmOnlyInBrowser = refDebounced(
  computed(() => filmPlaysOnlyInBrowser(shownChannels.value, audioEngine.levels.preview, filmTransport.states)),
  FILM_NOTE_DELAY_MS,
);

/** One line beside the heading while Bridge measures: why a channel is silent, or what is missing. */
const note = computed(() => {
  if (audioEngine.levels.origin !== 'bridge') {
    return '';
  }
  if (audioEngine.levels.stale) {
    return t('studio.audio.bridge.noReadings');
  }
  const project = store.project;
  for (const channel of shownChannels.value) {
    for (const source of project?.sources ?? []) {
      if (
        isVisualSoundSource(source) &&
        channel.sourceIds.includes(source.id) &&
        bridgeLacksVisualAudio({ online: bridge.isOnline, playsVisualAudio: bridge.playsVisualAudio })
      ) {
        return t('studio.audio.bridge.visual');
      }
      if (
        source.type === 'browser' &&
        channel.sourceIds.includes(source.id) &&
        bridge.isOnline &&
        !bridge.playsBrowserAudio
      ) {
        return t('studio.audio.bridge.page');
      }
      if (source.type !== 'audio' || !channel.sourceIds.includes(source.id)) {
        continue;
      }
      const issue = bridgeAudioIssue(source, bridge.sourceErrors[source.id]);
      if (issue) {
        return t(`studio.audio.bridge.${issue}`, { name: source.name });
      }
    }
  }
  if (filmOnlyInBrowser.value) {
    return t('studio.audio.bridge.filmPreview');
  }
  if (audioEngine.monitorSplit.value.player === 'bridge' && bridge.monitor?.state === 'failed') {
    return t('studio.audio.bridge.monitorFailed');
  }
  if ((project?.audioMixer.overlay.sounds.length ?? 0) > 0 && !bridge.playsOverlaySounds) {
    return t('studio.audio.bridge.overlayBrowserOnly');
  }
  const overlayIssue = overlayPlayback.bridgeIssue.value;
  if (overlayIssue && bridge.playsOverlaySounds) {
    return t(`studio.audio.bridge.${BRIDGE_OVERLAY_ISSUE_NOTES[overlayIssue]}`);
  }
  return '';
});
</script>

<template>
  <div
    class="gap-x-sm flex min-w-0 grow flex-col"
    data-tour="mixer"
  >
    <!-- The note shares the heading's line and takes no width of its own: a note that came or went
         must never resize the preview above. -->
    <div class="gap-x-sm flex items-baseline">
      <span class="text-label text-on-surface-dim font-mono uppercase">
        {{ t('studio.preview.mixer') }}
      </span>
      <p
        v-if="note"
        role="status"
        aria-atomic="true"
        :title="note"
        class="text-body-sm text-on-surface-dim -my-tiny w-0 grow truncate font-sans"
      >
        {{ note }}
      </p>
    </div>
    <!-- More channels than fit scroll sideways. The padding leaves room for the focus rings. -->
    <div class="gap-md -m-tiny p-tiny flex items-start overflow-x-auto">
      <div
        v-for="channel in audioChannels"
        :key="channel.id"
        class="gap-xxx-sm flex flex-col items-center"
        data-tour="mixer-channel"
      >
        <BaseLevelMeter
          :value="channel.value"
          :peak="channel.peak"
          :label="channel.label"
          :readout="channel.readout"
        />
        <BaseScrubField
          compact
          label=" "
          field-suffix="horizontal"
          suffix="dB"
          field-class="w-[64px]"
          :model-value="channel.faderDb"
          :min="FADER_DB_MIN"
          :max="FADER_DB_MAX"
          :step="0.5"
          @change="setFader(channel.id, $event)"
        />
        <button
          type="button"
          :class="inspectorToggleClass(channel.muted)"
          :aria-pressed="channel.muted"
          @click="toggleMute(channel.id, channel.muted)"
        >
          {{ t('studio.properties.labels.mute') }}
        </button>
      </div>
      <BaseLevelMeter
        :value="overlayMeter.value"
        :peak="overlayMeter.peak"
        :label="t('studio.audio.overlay.title')"
        :readout="overlayMeter.readout"
      />
      <BaseLevelMeter
        :value="masterMeter.value"
        :peak="masterMeter.peak"
        :label="t('studio.preview.master')"
        :readout="masterMeter.readout"
      />
    </div>
  </div>
</template>
