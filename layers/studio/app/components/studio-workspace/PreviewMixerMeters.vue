<script setup lang="ts">
import { audibleChannels } from '../../application/audio-meters';
import { useStudioAudioEngine } from '../../composables/useStudioAudioEngine';
import { normalizeLevelDb } from '../../models/audio.domain';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';

const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();
const audioEngine = useStudioAudioEngine();
const { t } = useI18n();

/** Bridge's meters show what is on Program, so the row follows the Program scene, not the editor's. */
const audioChannels = computed(() => {
  const project = store.project;
  if (!project) {
    return [];
  }
  const sceneId = audioEngine.levels.origin === 'bridge' ? bridge.programSceneId : store.activeSceneId;
  return audibleChannels(project, sceneId).map((channel) => {
    const reading = audioEngine.levels.channels[channel.id];
    const db = reading?.rmsDb ?? -60;
    return {
      id: channel.id,
      label: channel.name,
      value: normalizeLevelDb(db),
      peak: normalizeLevelDb(reading?.peakDb ?? -60),
      readout: String(Math.round(db)),
    };
  });
});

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
</script>

<template>
  <div class="gap-x-sm flex min-w-0 flex-col">
    <span class="text-label text-on-surface-dim font-mono uppercase">
      {{ t('studio.preview.mixer') }}
    </span>
    <div class="gap-md flex items-end">
      <BaseLevelMeter
        v-for="channel in audioChannels"
        :key="channel.id"
        :value="channel.value"
        :peak="channel.peak"
        :label="channel.label"
        :readout="channel.readout"
      />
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
