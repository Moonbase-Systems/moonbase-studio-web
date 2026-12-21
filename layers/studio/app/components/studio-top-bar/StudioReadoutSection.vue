<script setup lang="ts">
import { type MonitorLevel, type MonitorRowId, runtimeMonitor } from '../../application/runtime-monitor';
import { bridgePreviewRevision, bridgePreviewSnapshot } from '../../infrastructure/bridge/bridge-preview-feed';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { optionGroupClass, optionReadoutRowClass } from './studio-option-classes';

const { t, n } = useI18n();
const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();

const now = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  ticker = setInterval(() => {
    now.value = Date.now();
  }, 1000);
});
onBeforeUnmount(() => {
  if (ticker) {
    clearInterval(ticker);
  }
});

const stats = computed(() => (bridge.state.status === 'connected' ? bridge.state.stats : []));
const running = computed(() => bridge.sessionState === 'running' || bridge.sessionState === 'stopping');
const targetFps = computed(() => store.project?.settings.outputProfile.frameRate ?? 30);

const monitor = computed(() =>
  runtimeMonitor({ stats: stats.value, targetFps: targetFps.value, running: running.value, now: now.value }),
);

const LABEL: Record<MonitorRowId, string> = {
  fps: 'studio.options.fields.renderFps',
  bitrate: 'studio.options.fields.readoutBitrate',
  speed: 'studio.options.readout.speed',
  dropped: 'studio.options.readout.dropped',
  cpu: 'studio.options.fields.cpu',
  memory: 'studio.options.fields.memory',
};

const LEVEL_CLASS: Record<MonitorLevel, string> = {
  ok: 'text-on-surface',
  warn: 'text-warning',
  bad: 'text-error',
  none: 'text-on-surface-dim',
};

function format(id: MonitorRowId, value: number | null): string {
  if (value === null) {
    return '—';
  }
  switch (id) {
    case 'fps':
      return n(value, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
    case 'speed':
      return `${n(value, { maximumFractionDigits: 2, minimumFractionDigits: 2 })}×`;
    case 'memory':
      return n(value / 1024 / 1024, { maximumFractionDigits: 0 });
    default:
      return n(value, { maximumFractionDigits: 0 });
  }
}

/** Sparkline points over the last minute of bitrate. Gaps (`null`) break the line. */
const sparkline = computed(() => {
  const history = monitor.value.bitrateHistory;
  const peak = Math.max(1, ...history.map((value) => value ?? 0));
  const step = history.length > 1 ? 100 / (history.length - 1) : 0;
  const segments: string[] = [];
  let current: string[] = [];
  history.forEach((value, index) => {
    if (value === null) {
      if (current.length > 1) {
        segments.push(current.join(' '));
      }
      current = [];
      return;
    }
    current.push(`${(index * step).toFixed(2)},${(24 - (value / peak) * 22).toFixed(2)}`);
  });
  if (current.length > 1) {
    segments.push(current.join(' '));
  }
  return segments;
});

/** Upload of asset files to Bridge. `null` while Bridge is not connected. */
const assets = computed((): { text: string; level: MonitorLevel } | null => {
  if (!bridge.isOnline) {
    return null;
  }
  if (!bridge.canUploadAssets) {
    return { text: t('studio.options.readout.assetsOff'), level: 'none' };
  }
  const upload = bridge.assetUpload;
  if (upload.remaining > 0) {
    return { text: t('studio.options.readout.assetsRemaining', { count: upload.remaining }), level: 'warn' };
  }
  if (upload.failed > 0) {
    return { text: t('studio.options.readout.assetsFailed', { count: upload.failed }), level: 'bad' };
  }
  return { text: upload.active ? '…' : t('studio.options.readout.assetsDone'), level: 'ok' };
});

const software = computed(() => bridge.hello?.capabilities.renderer?.software === true);

const preview = computed(() => {
  void bridgePreviewRevision.value;
  void now.value;
  return bridgePreviewSnapshot();
});

const encoder = computed(() => {
  const encoders = bridge.hello?.capabilities.encoders ?? [];
  return encoders.length > 0 ? encoders.map((item) => item.name).join(', ') : '—';
});
</script>

<template>
  <section class="gap-xxx-sm flex flex-col">
    <h3 :class="optionGroupClass">{{ t('studio.options.groups.readout') }}</h3>
    <p
      v-if="!running"
      class="text-body-sm text-on-surface-dim font-sans"
    >
      {{ t('studio.options.readout.idle') }}
    </p>
    <p
      v-else-if="monitor.stale"
      class="text-body-sm text-warning font-sans"
      role="status"
    >
      {{ t('studio.options.readout.stale') }}
    </p>
    <ul class="flex flex-col">
      <li
        v-for="row in monitor.rows"
        :key="row.id"
        :class="optionReadoutRowClass"
      >
        <span class="text-body-sm text-on-surface-dim min-w-0 truncate font-sans">
          {{ t(LABEL[row.id]) }}
          <span
            v-if="row.id === 'fps'"
            class="text-on-surface-dim"
          >
            · {{ t('studio.options.readout.target', { fps: targetFps }) }}
          </span>
        </span>
        <span
          class="text-body-sm shrink-0 font-mono tabular-nums"
          :class="LEVEL_CLASS[row.level]"
        >
          {{ format(row.id, row.value) }}
        </span>
      </li>
      <li :class="optionReadoutRowClass">
        <span class="text-body-sm text-on-surface-dim font-sans">{{ t('studio.options.readout.encoder') }}</span>
        <span class="text-body-sm text-on-surface shrink-0 font-sans">{{ encoder }}</span>
      </li>
      <li
        v-if="software"
        :class="optionReadoutRowClass"
        role="status"
      >
        <span class="text-body-sm text-warning font-sans">{{ t('studio.options.readout.software') }}</span>
      </li>
      <li
        v-if="preview"
        :class="optionReadoutRowClass"
      >
        <span class="text-body-sm text-on-surface-dim font-sans">{{ t('studio.options.readout.preview') }}</span>
        <span class="text-body-sm text-on-surface shrink-0 font-mono tabular-nums">
          {{
            t('studio.options.readout.previewValue', {
              fps: n(preview.decodedFps, { maximumFractionDigits: 0 }),
              age: n(preview.frameAgeMs ?? 0, { maximumFractionDigits: 0 }),
              width: preview.width ?? 0,
              height: preview.height ?? 0,
              transport: t(`studio.options.clocks.transport_${preview.transport}`),
            })
          }}
        </span>
      </li>
      <li
        v-if="preview?.fellBack"
        :class="optionReadoutRowClass"
      >
        <span class="text-body-sm text-warning font-sans">{{ t('studio.options.readout.previewFellBack') }}</span>
      </li>
      <li
        v-if="assets"
        :class="optionReadoutRowClass"
      >
        <span class="text-body-sm text-on-surface-dim font-sans">{{ t('studio.options.readout.assets') }}</span>
        <span
          class="text-body-sm shrink-0 font-sans"
          :class="LEVEL_CLASS[assets.level]"
          role="status"
        >
          {{ assets.text }}
        </span>
      </li>
    </ul>

    <p :class="[optionGroupClass, 'mt-xx-lg']">{{ t('studio.options.readout.history') }}</p>
    <svg
      class="border-line h-[6.4rem] w-full max-w-[56rem] border"
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      role="img"
      :aria-label="t('studio.options.readout.history')"
    >
      <polyline
        v-for="(points, index) in sparkline"
        :key="index"
        :points="points"
        fill="none"
        class="stroke-accent"
        stroke-width="1"
        vector-effect="non-scaling-stroke"
      />
    </svg>
  </section>
</template>
