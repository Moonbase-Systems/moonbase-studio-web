<script setup lang="ts">
import { resolveStreamSettings, streamKeyMissing, streamSettingsIssue } from '../../application/stream-settings';
import {
  AUTO_ENCODER,
  STREAM_SERVICE_URL,
  STREAM_SERVICES,
  type StreamService,
} from '../../models/stream-output.domain';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { inspectorFocusRingClass } from '../properties-inspector/inspector-control-classes';
import type { StudioOptionSelectChoice } from './studio-option-catalog';
import { optionBoxClass, optionGroupClass, optionLabelClass, optionRowClass } from './studio-option-classes';
import StudioOptionSelect from './StudioOptionSelect.vue';

const { t } = useI18n();
const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();

const output = computed(() => store.project?.settings.output);
const settings = computed(() => resolveStreamSettings(output.value));
const profile = computed(() => store.project?.settings.outputProfile ?? null);
const issue = computed(() => streamSettingsIssue(output.value));
const keyMissing = computed(() => streamKeyMissing(output.value));
const running = computed(() => bridge.sessionState === 'running' || bridge.sessionState === 'stopping');

const drafts = reactive({ url: '', streamKey: '', videoBitrate: '', audioBitrate: '', keyframe: '' });
const showKey = ref(false);
const error = ref('');

watch(
  settings,
  (value) => {
    drafts.url = value.destination.url;
    drafts.streamKey = value.destination.streamKey;
    drafts.videoBitrate = String(value.video.bitrateKbps);
    drafts.audioBitrate = String(value.audio.bitrateKbps);
    drafts.keyframe = String(value.video.keyframeIntervalSec);
  },
  { immediate: true },
);

const serviceChoices = computed<StudioOptionSelectChoice[]>(() =>
  STREAM_SERVICES.map((service) => ({ value: service, label: t(`studio.options.values.${service}`) })),
);

const encoderChoices = computed<StudioOptionSelectChoice[]>(() => {
  const encoders = bridge.hello?.capabilities.encoders ?? [];
  const choices: StudioOptionSelectChoice[] = [
    { value: AUTO_ENCODER, label: t('studio.options.values.auto') },
    ...encoders.map((encoder) => ({ value: encoder.id, label: encoder.name })),
  ];
  const current = settings.value.video.encoder;
  if (!choices.some((choice) => choice.value === current)) {
    choices.push({ value: current, label: t('studio.options.stream.encoderMissing', { id: current }) });
  }
  return choices;
});

function report(ok: boolean): void {
  error.value = ok ? '' : t('studio.options.stream.invalid');
}

function setService(value: string): void {
  const service = STREAM_SERVICES.find((known) => known === value) as StreamService | undefined;
  if (!service) {
    return;
  }
  const suggested = STREAM_SERVICE_URL[service];
  const url = suggested || settings.value.destination.url;
  report(store.updateStreamOutput({ destination: { service, url } }).ok);
}

function commitUrl(): void {
  const url = drafts.url.trim();
  if (url === settings.value.destination.url) {
    return;
  }
  report(store.updateStreamOutput({ destination: { url } }).ok);
}

function commitKey(): void {
  const streamKey = drafts.streamKey.trim();
  if (streamKey === settings.value.destination.streamKey) {
    return;
  }
  report(store.updateStreamOutput({ destination: { streamKey } }).ok);
}

function parseNumber(raw: string): number | null {
  const value = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

function commitNumber(key: 'videoBitrate' | 'audioBitrate' | 'keyframe'): void {
  const value = parseNumber(drafts[key]);
  const current = settings.value;
  const ok =
    value !== null &&
    (key === 'videoBitrate'
      ? store.updateStreamOutput({ video: { bitrateKbps: Math.round(value) } }).ok
      : key === 'audioBitrate'
        ? store.updateStreamOutput({ audio: { bitrateKbps: Math.round(value) } }).ok
        : store.updateStreamOutput({ video: { keyframeIntervalSec: value } }).ok);
  report(ok);
  if (!ok) {
    drafts.videoBitrate = String(current.video.bitrateKbps);
    drafts.audioBitrate = String(current.audio.bitrateKbps);
    drafts.keyframe = String(current.video.keyframeIntervalSec);
  }
}

function setEncoder(encoder: string): void {
  report(store.updateStreamOutput({ video: { encoder } }).ok);
}

const numberRows = [
  { key: 'videoBitrate', label: 'studio.options.fields.videoBitrateKbps', unit: 'kb/s' },
  { key: 'keyframe', label: 'studio.options.fields.keyframeIntervalSec', unit: 's' },
  { key: 'audioBitrate', label: 'studio.options.fields.audioBitrateKbps', unit: 'kb/s' },
] as const;
</script>

<template>
  <section class="gap-xxx-sm flex flex-col">
    <p
      v-if="running"
      class="text-body-sm text-warning max-w-[56rem] font-sans"
      role="status"
    >
      {{ t('studio.options.stream.nextStart') }}
    </p>

    <div
      class="gap-xxx-sm flex flex-col"
      data-tour="options-transmission"
    >
      <h3 :class="optionGroupClass">{{ t('studio.options.groups.target') }}</h3>
      <div :class="optionRowClass">
        <label
          :class="optionLabelClass"
          for="studio-stream-service"
        >
          {{ t('studio.options.fields.target') }}
        </label>
        <StudioOptionSelect
          id="studio-stream-service"
          :model-value="settings.destination.service"
          :choices="serviceChoices"
          :disabled="!store.project"
          @update:model-value="setService"
        />
      </div>
      <div :class="optionRowClass">
        <label
          :class="optionLabelClass"
          for="studio-stream-url"
        >
          {{ t('studio.options.fields.serverUrl') }}
        </label>
        <input
          id="studio-stream-url"
          v-model="drafts.url"
          :class="optionBoxClass"
          type="url"
          inputmode="url"
          autocomplete="off"
          spellcheck="false"
          placeholder="rtmp://"
          :disabled="!store.project"
          @change="commitUrl"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
        />
      </div>
      <div :class="optionRowClass">
        <label
          :class="optionLabelClass"
          for="studio-stream-key"
        >
          {{ t('studio.options.fields.streamKey') }}
        </label>
        <input
          id="studio-stream-key"
          v-model="drafts.streamKey"
          :class="optionBoxClass"
          :type="showKey ? 'text' : 'password'"
          autocomplete="off"
          spellcheck="false"
          :disabled="!store.project"
          @change="commitKey"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
        />
        <button
          type="button"
          :class="[
            'text-label text-on-surface-dim hover:text-accent w-[9.6rem] shrink-0 text-left font-mono uppercase',
            inspectorFocusRingClass,
          ]"
          :aria-pressed="showKey"
          @click="showKey = !showKey"
        >
          {{ showKey ? t('studio.options.stream.hideKey') : t('studio.options.stream.showKey') }}
        </button>
      </div>
    </div>
    <p class="text-body-x-sm text-on-surface-dim max-w-[56rem] font-sans">
      {{ t('studio.options.stream.keyHint') }}
    </p>
    <p
      v-if="keyMissing"
      class="text-body-x-sm text-warning font-sans"
      role="status"
    >
      {{ t('studio.options.stream.keyMissing') }}
    </p>
    <p
      v-if="issue"
      class="text-body-x-sm text-warning font-sans"
      role="status"
    >
      {{ t(`studio.options.stream.issue.${issue}`) }}
    </p>

    <h3 :class="[optionGroupClass, 'mt-xx-lg']">{{ t('studio.options.groups.quality') }}</h3>
    <div
      v-if="profile"
      :class="optionRowClass"
    >
      <span :class="optionLabelClass">{{ t('studio.options.stream.frame') }}</span>
      <span class="text-body-sm text-on-surface-dim font-sans tabular-nums">
        {{
          t('studio.options.stream.frameValue', {
            width: profile.width,
            height: profile.height,
            fps: profile.frameRate,
          })
        }}
      </span>
    </div>
    <div
      v-for="row in numberRows"
      :key="row.key"
      :class="optionRowClass"
    >
      <label
        :class="optionLabelClass"
        :for="`studio-stream-${row.key}`"
      >
        {{ t(row.label) }}
      </label>
      <input
        :id="`studio-stream-${row.key}`"
        v-model="drafts[row.key]"
        :class="[optionBoxClass, 'tabular-nums']"
        inputmode="decimal"
        autocomplete="off"
        :disabled="!store.project"
        @change="commitNumber(row.key)"
        @keydown.enter="($event.target as HTMLInputElement).blur()"
      />
      <span
        class="text-label text-on-surface-dim w-[4.8rem] shrink-0 font-mono uppercase"
        aria-hidden="true"
      >
        {{ row.unit }}
      </span>
    </div>

    <h3 :class="[optionGroupClass, 'mt-xx-lg']">{{ t('studio.options.groups.encoder') }}</h3>
    <div :class="optionRowClass">
      <label
        :class="optionLabelClass"
        for="studio-stream-encoder"
      >
        {{ t('studio.options.fields.encoder') }}
      </label>
      <StudioOptionSelect
        id="studio-stream-encoder"
        :model-value="settings.video.encoder"
        :choices="encoderChoices"
        :disabled="!store.project"
        @update:model-value="setEncoder"
      />
    </div>

    <p
      v-if="error"
      class="text-body-x-sm text-error font-sans"
      role="alert"
    >
      {{ error }}
    </p>
  </section>
</template>
