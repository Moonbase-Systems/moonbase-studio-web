<script setup lang="ts">
import { useFrameClocks } from '../../composables/useFrameClocks';
import { usePreviewTransport } from '../../composables/usePreviewTransport';
import {
  formatAspectRatio,
  matchingOutputPresetSize,
  OUTPUT_PRESETS,
  type OutputPreset,
} from '../../models/output-profile.domain';
import {
  effectivePreviewFrameRate,
  PREVIEW_FRAME_RATES,
  type PreviewFrameRate,
} from '../../models/preview-rate.domain';
import { PREVIEW_TRANSPORTS, type PreviewTransport, previewWireFormat } from '../../models/preview-transport.domain';
import { CREATOR_FRAME_RATES, type CreatorFrameRate, PROGRAM_FRAME_RATES } from '../../playback/frame-clock';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { inspectorFocusRingClass } from '../properties-inspector/inspector-control-classes';
import { optionBoxClass, optionGroupClass, optionLabelClass, optionRowClass } from './studio-option-classes';

const { t } = useI18n();
const store = useStudioSessionStore();
const {
  effective: creatorRate,
  stored: storedCreatorRate,
  available: creatorRateAvailable,
  setCreatorFrameRate,
} = useFrameClocks();

const config = useRuntimeConfig();
const { transport: previewTransport, setPreviewTransport } = usePreviewTransport();
/** What `auto` resolves to on this computer, shown on its button. */
const autoTransport = computed(() => previewWireFormat('auto', String(config.public.bridgeUrl)));
const transportLabel = (value: PreviewTransport): string =>
  value === 'auto'
    ? t('studio.options.clocks.transportAuto', { format: t(`studio.options.clocks.transport_${autoTransport.value}`) })
    : t(`studio.options.clocks.transport_${value}`);

const profile = computed(() => store.project?.settings.outputProfile ?? null);
const drafts = reactive({ name: '', width: '', height: '' });
const formatError = ref('');

watch(
  profile,
  (value) => {
    if (!value) {
      return;
    }
    drafts.name = value.name;
    drafts.width = String(value.width);
    drafts.height = String(value.height);
    formatError.value = '';
  },
  { immediate: true },
);

const matchedPresetId = computed(() => {
  const current = profile.value;
  if (!current) {
    return null;
  }
  return matchingOutputPresetSize(current)?.id ?? null;
});

const previewStored = computed(() => store.project?.settings.preview?.frameRate ?? null);
const previewRate = computed(() => effectivePreviewFrameRate(previewStored.value, profile.value?.frameRate ?? 30));
const programIsCustom = computed(() => {
  const rate = profile.value?.frameRate;
  return rate !== undefined && rate !== 30 && rate !== 60;
});

function revertDrafts(): void {
  const current = profile.value;
  if (!current) {
    return;
  }
  drafts.name = current.name;
  drafts.width = String(current.width);
  drafts.height = String(current.height);
}

function parsePositive(raw: string): number | null {
  const parsed = Number(raw.trim().replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

function aspectBox(preset: OutputPreset): Record<string, string> {
  const ratio = `${preset.width} / ${preset.height}`;
  if (preset.width >= preset.height) {
    return { width: '100%', aspectRatio: ratio };
  }
  return { height: '100%', aspectRatio: ratio };
}

function applyPreset(presetId: string): void {
  formatError.value = '';
  store.applyOutputPreset(presetId);
}

function commitName(): void {
  const current = profile.value;
  if (!current) {
    return;
  }
  const name = drafts.name.trim();
  if (name.length === 0 || name.length > 128) {
    formatError.value = t('studio.options.outputFormat.invalid');
    revertDrafts();
    return;
  }
  formatError.value = '';
  if (name === current.name) {
    return;
  }
  store.updateOutputProfileName(name);
}

function commitNumber(key: 'width' | 'height'): void {
  const current = profile.value;
  if (!current) {
    return;
  }
  const parsed = parsePositive(drafts[key]);
  if (parsed === null) {
    formatError.value = t('studio.options.outputFormat.invalid');
    revertDrafts();
    return;
  }
  formatError.value = '';
  if (parsed === current[key]) {
    drafts[key] = String(current[key]);
    return;
  }
  store.updateOutputProfile({ [key]: parsed });
}

function setProgramRate(rate: 30 | 60): void {
  formatError.value = '';
  store.updateOutputProfile({ frameRate: rate });
}

function setPreviewRate(rate: PreviewFrameRate | null): void {
  store.updatePreviewFrameRate(rate);
}

function setCreatorRate(rate: CreatorFrameRate): void {
  setCreatorFrameRate(rate);
}

const rateButtonClass = (pressed: boolean, disabled = false): string =>
  [
    'h-row min-w-[5.6rem] border px-xxx-sm font-mono text-label uppercase tabular-nums transition-colors duration-short',
    inspectorFocusRingClass,
    disabled ? 'cursor-not-allowed border-dashed border-line text-on-surface-dim' : '',
    !disabled && pressed ? 'border-accent text-accent' : '',
    !disabled && !pressed ? 'border-line text-on-surface hover:border-on-surface-dim' : '',
  ].join(' ');
</script>

<template>
  <section class="gap-xxx-sm flex flex-col">
    <h3 :class="optionGroupClass">
      {{ t('studio.options.outputFormat.title') }}
    </h3>
    <div
      class="gap-xxx-sm grid max-w-[72rem] grid-cols-1 md:grid-cols-2"
      role="list"
    >
      <button
        v-for="preset in OUTPUT_PRESETS"
        :key="preset.id"
        type="button"
        role="listitem"
        :class="[
          'gap-x-sm px-x-sm py-xxx-sm duration-short relative flex items-center border text-left transition-colors',
          inspectorFocusRingClass,
          matchedPresetId === preset.id ? 'border-accent' : 'border-line hover:bg-surface-container-high',
        ]"
        :aria-pressed="matchedPresetId === preset.id"
        @click="applyPreset(preset.id)"
      >
        <span class="size-xxxx-lg flex shrink-0 items-center justify-center">
          <span
            class="max-h-full max-w-full border"
            :class="matchedPresetId === preset.id ? 'border-accent' : 'border-on-surface-dim'"
            :style="aspectBox(preset)"
          />
        </span>
        <span class="gap-x-tiny flex min-w-0 flex-col">
          <span
            class="text-body-sm block truncate font-sans"
            :class="matchedPresetId === preset.id ? 'text-accent' : 'text-on-surface'"
          >
            {{ preset.name }}
          </span>
          <span class="text-label text-on-surface-dim block font-mono uppercase tabular-nums">
            {{ preset.width }}×{{ preset.height }} · {{ formatAspectRatio(preset.width, preset.height) }}
          </span>
          <span class="text-body-x-sm text-on-surface-dim block truncate font-sans">
            {{ t(`studio.options.outputFormat.presets.${preset.id}`) }}
          </span>
        </span>
      </button>
    </div>

    <div :class="[optionRowClass, 'mt-md']">
      <label
        :class="optionLabelClass"
        for="studio-output-format-name"
      >
        {{ t('studio.options.outputFormat.name') }}
      </label>
      <input
        id="studio-output-format-name"
        v-model="drafts.name"
        :class="optionBoxClass"
        autocomplete="off"
        :disabled="!profile"
        @change="commitName"
        @keydown.enter="($event.target as HTMLInputElement).blur()"
      />
    </div>
    <div
      v-for="key in ['width', 'height'] as const"
      :key="key"
      :class="optionRowClass"
    >
      <label
        :class="optionLabelClass"
        :for="`studio-output-format-${key}`"
      >
        {{ t(`studio.options.outputFormat.${key}`) }}
      </label>
      <input
        :id="`studio-output-format-${key}`"
        v-model="drafts[key]"
        :class="[optionBoxClass, 'tabular-nums']"
        inputmode="decimal"
        autocomplete="off"
        :disabled="!profile"
        @change="commitNumber(key)"
        @keydown.enter="($event.target as HTMLInputElement).blur()"
      />
      <span
        class="text-label text-on-surface-dim w-[4.8rem] shrink-0 font-mono uppercase"
        aria-hidden="true"
      >
        px
      </span>
    </div>

    <div :class="[optionRowClass, 'mt-md']">
      <span :class="optionLabelClass">{{ t('studio.options.clocks.program') }}</span>
      <div
        class="gap-xxx-sm flex min-w-0 flex-1 flex-wrap"
        role="group"
        :aria-label="t('studio.options.clocks.program')"
      >
        <button
          v-for="rate in PROGRAM_FRAME_RATES"
          :key="rate"
          type="button"
          :class="rateButtonClass(profile?.frameRate === rate)"
          :aria-pressed="profile?.frameRate === rate"
          :disabled="!profile"
          @click="setProgramRate(rate)"
        >
          {{ rate }}
        </button>
        <span
          v-if="programIsCustom"
          class="text-label text-on-surface-dim self-center font-mono uppercase tabular-nums"
        >
          {{ t('studio.options.clocks.programCustom', { fps: profile?.frameRate }) }}
        </span>
      </div>
    </div>

    <div :class="optionRowClass">
      <span :class="optionLabelClass">{{ t('studio.options.clocks.preview') }}</span>
      <div
        class="gap-xxx-sm flex min-w-0 flex-1 flex-wrap"
        role="group"
        :aria-label="t('studio.options.clocks.preview')"
      >
        <button
          type="button"
          :class="rateButtonClass(previewStored === null)"
          :aria-pressed="previewStored === null"
          :disabled="!profile"
          @click="setPreviewRate(null)"
        >
          {{ t('studio.options.clocks.previewAuto', { fps: previewRate }) }}
        </button>
        <button
          v-for="rate in PREVIEW_FRAME_RATES"
          :key="rate"
          type="button"
          :class="rateButtonClass(previewStored === rate)"
          :aria-pressed="previewStored === rate"
          :disabled="!profile"
          @click="setPreviewRate(rate)"
        >
          {{ rate }}
        </button>
      </div>
    </div>

    <div :class="optionRowClass">
      <span :class="optionLabelClass">{{ t('studio.options.clocks.transport') }}</span>
      <div
        class="gap-xxx-sm flex min-w-0 flex-1 flex-wrap"
        role="group"
        :aria-label="t('studio.options.clocks.transport')"
      >
        <button
          v-for="value in PREVIEW_TRANSPORTS"
          :key="value"
          type="button"
          :class="rateButtonClass(previewTransport === value)"
          :aria-pressed="previewTransport === value"
          @click="setPreviewTransport(value)"
        >
          {{ transportLabel(value) }}
        </button>
      </div>
    </div>

    <div :class="optionRowClass">
      <span :class="optionLabelClass">{{ t('studio.options.clocks.creator') }}</span>
      <div
        class="gap-xxx-sm flex min-w-0 flex-1 flex-wrap"
        role="group"
        :aria-label="t('studio.options.clocks.creator')"
      >
        <button
          v-for="rate in CREATOR_FRAME_RATES"
          :key="rate"
          type="button"
          :class="rateButtonClass(creatorRate === rate, !creatorRateAvailable(rate))"
          :aria-pressed="storedCreatorRate === rate"
          :disabled="!creatorRateAvailable(rate)"
          :title="creatorRateAvailable(rate) ? undefined : t('studio.options.clocks.creatorUnavailable')"
          @click="setCreatorRate(rate)"
        >
          {{ rate }}
        </button>
      </div>
    </div>
    <ul class="text-body-x-sm text-on-surface-dim max-w-[56rem] list-none font-sans">
      <li>{{ t('studio.options.clocks.programHint') }}</li>
      <li>{{ t('studio.options.clocks.previewHint') }}</li>
      <li>{{ t('studio.options.clocks.transportHint') }}</li>
      <li>{{ t('studio.options.clocks.creatorHint') }}</li>
    </ul>
    <p
      v-if="formatError"
      class="text-body-x-sm text-error font-sans"
      role="alert"
    >
      {{ formatError }}
    </p>
  </section>
</template>
