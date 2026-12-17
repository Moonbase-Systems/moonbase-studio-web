<script setup lang="ts">
import {
  recordingReadout,
  type RecordingReadoutLevel,
  type RecordingReadoutRow,
} from '../../application/recording-readout';
import { useBridgeRecording } from '../../composables/useBridgeRecording';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { optionGroupClass, optionReadoutRowClass, optionTextActionClass } from './studio-option-classes';

const { t, n } = useI18n();
const bridge = useBridgeConnectionStore();
const recording = useBridgeRecording();

const EMPTY = '—';
const GIGABYTE = 1024 ** 3;
const MEGABYTE = 1024 ** 2;

const sample = computed(() => (bridge.state.status === 'connected' ? (bridge.state.stats.at(-1) ?? null) : null));
const rows = computed(() => recordingReadout({ sample: sample.value, recording: bridge.recording }));

const status = computed(() => recording.controls.value.status);

const bytesLabel = (bytes: number): string =>
  bytes >= GIGABYTE
    ? `${n(bytes / GIGABYTE, { maximumFractionDigits: 1 })} GB`
    : `${n(bytes / MEGABYTE, { maximumFractionDigits: 1 })} MB`;

const valueLabel = (row: RecordingReadoutRow): string => {
  if (row.value === null) {
    return EMPTY;
  }
  switch (row.key) {
    case 'size':
    case 'free':
      return bytesLabel(row.value);
    case 'fps':
      return n(row.value, { maximumFractionDigits: 1 });
    case 'speed':
      return `${n(row.value, { maximumFractionDigits: 2 })}×`;
    case 'filled':
    case 'dropped':
      return `${n(row.value)} ms`;
    default:
      return n(row.value);
  }
};

const levelClass = (level: RecordingReadoutLevel): string => {
  switch (level) {
    case 'warn':
      return 'text-warning';
    case 'bad':
      return 'text-error';
    default:
      return 'text-on-surface';
  }
};
</script>

<template>
  <section
    class="gap-xxx-sm mb-md flex flex-col"
    data-bridge-recording-readout
  >
    <h2 :class="optionGroupClass">
      {{ t('studio.bridgeRecording.readout.title') }}
    </h2>
    <dl class="flex flex-col">
      <div :class="optionReadoutRowClass">
        <dt class="text-body-sm text-on-surface-dim font-sans">{{ t('studio.bridgeRecording.readout.state') }}</dt>
        <dd class="text-state text-on-surface font-sans">{{ t(`studio.bridgeRecording.status.${status}`) }}</dd>
      </div>
      <div :class="optionReadoutRowClass">
        <dt class="text-body-sm text-on-surface-dim font-sans">{{ t('studio.bridgeRecording.readout.folder') }}</dt>
        <dd class="text-body-sm text-on-surface min-w-0 truncate font-sans">
          {{ recording.folder.value ?? t('studio.bridgeRecording.readout.folderUnknown') }}
        </dd>
      </div>
      <div :class="optionReadoutRowClass">
        <dt class="text-body-sm text-on-surface-dim font-sans">{{ t('studio.bridgeRecording.readout.file') }}</dt>
        <dd class="text-body-sm text-on-surface min-w-0 truncate font-sans">{{ recording.file.value ?? EMPTY }}</dd>
      </div>
      <div
        v-for="row in rows"
        :key="row.key"
        :class="optionReadoutRowClass"
        :data-readout-row="row.key"
      >
        <dt class="text-body-sm text-on-surface-dim font-sans">{{ t(`studio.bridgeRecording.readout.${row.key}`) }}</dt>
        <dd :class="['text-body-sm font-sans tabular-nums', levelClass(row.level)]">{{ valueLabel(row) }}</dd>
      </div>
    </dl>
    <div
      v-if="bridge.canOpenRecordingFolder"
      class="gap-xxx-sm flex flex-col items-start"
    >
      <button
        type="button"
        :class="optionTextActionClass"
        :disabled="!recording.canOpenFolder.value"
        data-bridge-recording-open-folder
        @click="recording.openFolder()"
      >
        {{ t('studio.bridgeRecording.openFolder') }}
      </button>
      <p
        v-if="recording.openFolderError.value"
        class="text-body-x-sm text-error max-w-[56rem] font-sans"
        role="alert"
        data-bridge-recording-open-folder-error
      >
        {{
          recording.openFolderError.value === 'missing'
            ? t('studio.bridgeRecording.openFolderFailed')
            : t('studio.bridgeRecording.error.no_answer')
        }}
      </p>
    </div>
  </section>
</template>
