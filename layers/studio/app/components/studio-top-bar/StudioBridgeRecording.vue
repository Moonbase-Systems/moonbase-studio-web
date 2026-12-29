<script setup lang="ts">
import { gigabytes } from '../../application/recording-errors';
import { useBridgeRecording } from '../../composables/useBridgeRecording';
import { useOutputRehearsalStore } from '../../store/output-rehearsal.store';

const { t, n } = useI18n();
const recording = useBridgeRecording();
const { controls, notice } = recording;
const rehearsal = useOutputRehearsalStore();

/** Seconds tick while the file is being written. */
const now = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | null = null;
watch(
  () => recording.recordingSince.value !== null,
  (running) => {
    if (running && !ticker) {
      now.value = Date.now();
      ticker = setInterval(() => {
        now.value = Date.now();
      }, 1000);
    } else if (!running && ticker) {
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

const clock = computed(() => {
  const since = recording.recordingSince.value;
  const seconds = since === null ? 0 : Math.max(0, Math.floor((now.value - since) / 1000));
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
});

/**
 * The state word, short below the widest screens: the bar has no room for two long words, and the
 * stream status beside it already takes one. The long word is in the tooltip.
 */
const word = computed(() => {
  if (rehearsal.recording) {
    return 'rehearsal' as const;
  }
  if (controls.value.active) {
    return controls.value.status;
  }
  return notice.value?.kind === 'error' ? ('error' as const) : null;
});
const wordClass = computed(() => {
  switch (word.value) {
    case 'recording':
    case 'rehearsal':
      return 'text-accent';
    case 'error':
      return 'text-error';
    default:
      return 'text-warning';
  }
});

/** Folder and file together, for the tooltip. The operator finds the file there. */
const where = computed(() => {
  const name = recording.file.value;
  if (!name) {
    return undefined;
  }
  const folder = recording.folder.value;
  return folder ? t('studio.bridgeRecording.where', { folder, file: name }) : name;
});

const failureText = computed(() => {
  const current = notice.value;
  if (current?.kind !== 'error') {
    return null;
  }
  const { failure } = current;
  const base = t(`studio.bridgeRecording.error.${failure.reason}`, { encoder: failure.encoder ?? '?' });
  return failure.reason === 'disk_low' && failure.freeBytes !== null
    ? `${base} ${t('studio.bridgeRecording.freeLeft', { free: n(gigabytes(failure.freeBytes), { maximumFractionDigits: 1 }) })}`
    : base;
});

const buttonClass =
  'inline-flex h-control shrink-0 items-center gap-xxx-sm border border-on-surface-dim px-x-sm font-sans text-body-sm text-on-surface transition-colors duration-short hover:border-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:border-dashed disabled:border-line disabled:bg-transparent disabled:text-on-surface-dim';
const goClass = `${buttonClass} border-accent bg-accent font-bold text-on-accent hover:border-accent-dim hover:bg-accent-dim`;
const stopClass = `${buttonClass} hover:border-error hover:text-error`;
</script>

<template>
  <div
    v-if="controls.active || controls.showStart || notice"
    class="gap-md relative flex min-w-0 shrink items-center"
    role="group"
    :aria-label="t('studio.bridgeRecording.group')"
    :title="controls.active ? where : undefined"
    data-bridge-recording
  >
    <span
      class="bg-line h-xx-lg w-px shrink-0"
      aria-hidden="true"
    />
    <span
      v-if="word"
      :class="[
        'gap-xxx-sm text-label inline-flex shrink-0 items-center whitespace-nowrap font-mono uppercase',
        wordClass,
      ]"
      :title="t(`studio.bridgeRecording.status.${word}`)"
      role="status"
      data-bridge-recording-word
    >
      <span
        class="size-xxx-sm shrink-0 rounded-full bg-current"
        aria-hidden="true"
      />
      <span class="2xl:hidden">{{ t(`studio.bridgeRecording.statusShort.${word}`) }}</span>
      <span class="hidden 2xl:inline">{{ t(`studio.bridgeRecording.status.${word}`) }}</span>
    </span>

    <template v-if="controls.active">
      <span
        v-if="controls.status === 'recording'"
        class="text-body-sm text-on-surface font-sans tabular-nums"
        >{{ clock }}</span
      >
      <BaseStatusBadge
        v-if="recording.lowDisk.value"
        state="warning"
        :label="t('studio.bridgeRecording.lowDisk')"
        :title="t('studio.bridgeRecording.lowDiskHint')"
        live
      />
      <button
        v-if="controls.canStop || recording.pending.value === 'stop'"
        type="button"
        :class="stopClass"
        :disabled="!controls.canStop"
        :aria-label="t('studio.bridgeRecording.stop')"
        :title="t('studio.bridgeRecording.stop')"
        data-bridge-recording-stop
        @click="recording.stop()"
      >
        <Icon
          name="mdi:stop"
          class="size-md shrink-0"
          aria-hidden="true"
        />
        <span class="hidden 2xl:inline">{{ t('studio.bridgeRecording.stop') }}</span>
      </button>
    </template>

    <button
      v-else-if="controls.showStart"
      type="button"
      :class="goClass"
      :disabled="!controls.canStart"
      :title="rehearsal.active ? undefined : t('studio.bridgeRecording.hint')"
      data-bridge-recording-start
      @click="recording.start()"
    >
      <Icon
        name="mdi:record-rec"
        class="size-md shrink-0"
        aria-hidden="true"
      />
      {{ t('studio.bridgeRecording.record') }}
    </button>

    <template v-if="notice?.kind === 'saved'">
      <span
        class="text-body-sm text-on-surface-dim min-w-0 max-w-[36rem] truncate font-sans"
        :title="where"
        data-bridge-recording-saved
      >
        <span class="2xl:hidden">{{ t('studio.bridgeRecording.saved') }}</span>
        <span class="hidden 2xl:inline">{{ t('studio.bridgeRecording.savedFile', { file: notice.file }) }}</span>
      </span>
      <button
        type="button"
        class="text-on-surface-dim hover:text-on-surface focus-visible:ring-accent size-control focus-visible:ring-offset-surface inline-flex shrink-0 items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
        :aria-label="t('studio.bridgeRecording.close')"
        @click="recording.closeNotice()"
      >
        <Icon
          name="mdi:close"
          class="size-md"
          aria-hidden="true"
        />
      </button>
    </template>

    <template v-else-if="notice?.kind === 'error'">
      <div
        class="border-line bg-surface-container p-md gap-sm absolute right-0 top-full z-40 mt-1 flex w-[36rem] max-w-[calc(100vw-2rem)] flex-col border"
        role="alert"
        data-bridge-recording-error
      >
        <p class="text-body-sm text-on-surface font-sans">{{ failureText }}</p>
        <p
          v-if="recording.file.value"
          class="text-body-x-sm text-on-surface-dim break-all font-sans"
        >
          {{ where }}
        </p>
        <div class="gap-sm flex justify-end">
          <button
            v-if="controls.canStart"
            type="button"
            :class="goClass"
            data-bridge-recording-retry
            @click="recording.start()"
          >
            {{ t('studio.bridgeRecording.retry') }}
          </button>
          <button
            type="button"
            :class="buttonClass"
            @click="recording.closeNotice()"
          >
            {{ t('studio.bridgeRecording.close') }}
          </button>
        </div>
      </div>
    </template>
  </div>
</template>
