<script setup lang="ts">
import {
  clampInset,
  DEFAULT_INSET,
  type InsetBox,
  isMonitorLayout,
  type MonitorLayout,
  type MonitorPane,
  monitorSlots,
  moveInset,
  parseInsetBox,
  resizeInset,
} from '../../application/monitor-layout';
import { programView } from '../../application/program-view';
import { noteEditorCanvasShown } from '../../composables/useBridgeSourcePreviews';
import { cameraMatchIssues } from '../../composables/useCameraDeviceMatching';
import { useStudioCompositionEngine } from '../../composables/useCompositionEngine';
import { useFrameClocks } from '../../composables/useFrameClocks';
import { useStudioAudioEngine } from '../../composables/useStudioAudioEngine';
import { assetSessionRevision } from '../../infrastructure/assets/asset-session';
import { bridgePreviewRevision } from '../../infrastructure/bridge/bridge-preview-feed';
import { channelAudibleInScene, normalizeLevelDb } from '../../models/audio.domain';
import { outputFrame } from '../../models/output-profile.domain';
import { sourcePreviewFrameRate } from '../../models/project-frame-rates';
import type { AudioVisualElement } from '../../models/scene-elements/audio-element.domain';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { ProgramTally } from '../program-tally';
import { screenStreamRevision } from '../properties-inspector/screen-preview-stream';
import MonitorInsetControls from './MonitorInsetControls.vue';
import PreviewSignalField from './PreviewSignalField.vue';
import ProgramMonitor from './ProgramMonitor.vue';
import SceneBrowserFrames from './SceneBrowserFrames.vue';
import SceneTransformOverlay from './SceneTransformOverlay.vue';

const store = useStudioSessionStore();
const { t } = useI18n();
const compositionEngine = useStudioCompositionEngine();
const clocks = useFrameClocks();
const audioEngine = useStudioAudioEngine();
const { host, isReady, lastError } = compositionEngine;

const activeScene = computed(() => store.activeScene ?? undefined);
const bridge = useBridgeConnectionStore();

const program = computed(() => programView(bridge.state, store.project?.scenes ?? [], store.activeSceneId));
/** The edited scene is the one on Program: the frame takes the red tally. */
const editingProgram = computed(() => program.value.kind === 'scene' && program.value.activeIsProgram);
const programOnAir = computed(() => program.value.kind === 'scene' && program.value.onAir);

/** Whether the scene in the editor is the one Bridge has on Program, and what is there otherwise. */
const programBadge = computed(() => {
  const view = program.value;
  switch (view.kind) {
    case 'standalone':
      return { state: 'idle' as const, label: t('studio.preview.resting') };
    case 'not_loaded':
      return { state: 'idle' as const, label: t('studio.preview.programNotLoaded') };
    case 'empty':
      return { state: 'idle' as const, label: t('studio.preview.programEmpty') };
    default:
      if (view.activeIsProgram) {
        return view.onAir
          ? { state: 'live' as const, label: t('studio.preview.onAir') }
          : { state: 'ok' as const, label: t('studio.preview.onProgram') };
      }
      return {
        state: 'idle' as const,
        label: t('studio.preview.programElsewhere', { scene: view.name ?? '—' }),
      };
  }
});

function onEmptyPreviewPointerDown(event: PointerEvent) {
  const target = event.target;
  if (!(target instanceof Element)) {
    return;
  }
  if (target.closest('button, input, select, textarea, a')) {
    return;
  }
  store.clearSelection();
}

function onPreviewPointerDown(event: PointerEvent) {
  onEmptyPreviewPointerDown(event);
  const root = event.currentTarget;
  const target = event.target;
  if (!(root instanceof HTMLElement) || !(target instanceof Element)) {
    return;
  }
  if (target.closest('input, textarea, select, button, a')) {
    return;
  }
  root.focus({ preventScroll: true });
}

/** Program from Bridge can be shown next to the editor preview. */
const programAvailable = computed(() => bridge.isSessionUsable && bridge.canPreviewProgram);

const LAYOUT_KEY = 'moonbase.studio.monitorLayout';
const INSET_KEY = 'moonbase.studio.monitorInset';
const readLayout = (): MonitorLayout => {
  try {
    const stored = localStorage.getItem(LAYOUT_KEY);
    return isMonitorLayout(stored) ? stored : 'pip';
  } catch {
    return 'pip';
  }
};
const layout = ref<MonitorLayout>('pip');
/** Program in the large slot of the picture in picture. */
const swapped = ref(false);
/** Where the small window is, as the operator left it. */
const inset = ref<InsetBox>(DEFAULT_INSET);
onMounted(() => {
  layout.value = readLayout();
  try {
    const stored = localStorage.getItem(INSET_KEY);
    inset.value = (stored && parseInsetBox(JSON.parse(stored))) || DEFAULT_INSET;
  } catch {
    inset.value = DEFAULT_INSET;
  }
});

/** The panel the windows share, measured so the small window can be kept inside it. */
const panel = ref<HTMLElement | null>(null);
const panelSize = ref({ width: 16, height: 9 });
let panelObserver: ResizeObserver | null = null;
watch(panel, (node) => {
  panelObserver?.disconnect();
  if (!node || typeof ResizeObserver === 'undefined') {
    return;
  }
  panelObserver = new ResizeObserver(([entry]) => {
    if (entry && entry.contentRect.width > 0 && entry.contentRect.height > 0) {
      panelSize.value = { width: entry.contentRect.width, height: entry.contentRect.height };
    }
  });
  panelObserver.observe(node);
});
onBeforeUnmount(() => panelObserver?.disconnect());

const panelAspect = computed(() => panelSize.value.width / panelSize.value.height);
/** The small window, kept inside the panel also when the panel shrinks. */
const insetBox = computed(() => clampInset(inset.value, panelAspect.value, aspectValue.value));

function moveInsetBy(dx: number, dy: number) {
  inset.value = moveInset(
    insetBox.value,
    dx / panelSize.value.width,
    dy / panelSize.value.height,
    panelAspect.value,
    aspectValue.value,
  );
}

function resizeInsetBy(dx: number) {
  inset.value = resizeInset(insetBox.value, dx / panelSize.value.width, panelAspect.value, aspectValue.value);
}

function storeInset() {
  try {
    localStorage.setItem(INSET_KEY, JSON.stringify(insetBox.value));
  } catch {
    // A private window keeps the place only for this page.
  }
}
watch(layout, (value) => {
  try {
    localStorage.setItem(LAYOUT_KEY, value);
  } catch {
    // A private window keeps the choice only for this page.
  }
});

const slots = computed(() => monitorSlots(layout.value, programAvailable.value, swapped.value));
const showsPane = (pane: MonitorPane) => slots.value.main.includes(pane) || slots.value.inset === pane;

// Bridge previews pause while the editor pane is not on screen.
watch(
  () => showsPane('preview'),
  (shown) => noteEditorCanvasShown(shown),
  { immediate: true },
);
onBeforeUnmount(() => noteEditorCanvasShown(false));

const layoutItems = computed(() => [
  { id: 'preview', label: t('studio.preview.layout.preview'), icon: 'material-symbols:edit-square-outline' },
  { id: 'program', label: t('studio.preview.layout.program'), icon: 'material-symbols:live-tv-outline' },
  { id: 'split', label: t('studio.preview.layout.split'), icon: 'material-symbols:vertical-split-outline' },
  { id: 'pip', label: t('studio.preview.layout.pip'), icon: 'material-symbols:picture-in-picture-alt-outline' },
]);

function setLayout(value: string) {
  if (isMonitorLayout(value)) {
    layout.value = value;
  }
}

/** Place and size of the small window; the large panes lay themselves out. */
function paneStyle(pane: MonitorPane) {
  if (slots.value.inset !== pane) {
    return { containerType: 'size' };
  }
  const box = insetBox.value;
  return {
    containerType: 'size',
    left: `${box.x * 100}%`,
    top: `${box.y * 100}%`,
    width: `${box.w * 100}%`,
    // An explicit height, not aspect-ratio: the pane is a size container, and the frames inside
    // fit themselves to its height in container units.
    height: `${((box.w * panelAspect.value) / aspectValue.value) * 100}%`,
  };
}

/** Classes of a pane: large, the small window in the corner, or kept laid out but hidden. */
function paneClass(pane: MonitorPane) {
  if (slots.value.main.includes(pane)) {
    return 'relative flex min-h-0 min-w-0 flex-1 items-center justify-center';
  }
  if (slots.value.inset === pane) {
    return 'absolute z-20 flex items-center justify-center';
  }
  // The editor keeps its size while hidden, so Pixi does not resize when it comes back.
  return 'pointer-events-none invisible absolute inset-0 flex items-center justify-center';
}

const frame = computed(() => outputFrame(store.project));
const aspectValue = computed(() => {
  const v = frame.value;
  if (v.height === 0 || v.width === 0) {
    return 16 / 9;
  }
  return v.width / v.height;
});

/** Fit a 16:9 (or project) frame in the slot without stretching it into the column. */
const frameStyle = computed(() => ({
  aspectRatio: String(aspectValue.value),
  width: `min(100cqw, calc(100cqh * ${aspectValue.value}))`,
}));

const resolutionLabel = computed(() =>
  t('studio.preview.heading', {
    width: frame.value.width,
    height: frame.value.height,
  }),
);

const creatorPace = ref({ cap: 60, achievedFps: null as number | null });
let paceTimer: ReturnType<typeof setInterval> | null = null;

const formatFps = (value: number): string => (Number.isInteger(value) ? String(value) : value.toFixed(2));

const clockLabel = computed(() => {
  const achieved = creatorPace.value.achievedFps;
  const creator = achieved === null ? clocks.effective.value : Math.round(achieved);
  return t('studio.preview.clocks', {
    creator: formatFps(creator),
    capture: sourcePreviewFrameRate(store.project),
    program: formatFps(frame.value.frameRate),
  });
});

const showPlaceholder = computed(() => !isReady.value || !store.activeScene);
const renderFailed = computed(() => lastError.value?.kind === 'render-failed');

const audioChannels = computed(() => {
  const scene = activeScene.value;
  const project = store.project;
  if (!scene || !project) {
    return [];
  }
  const enabled = new Set(
    scene.elements
      .filter((element): element is AudioVisualElement => element.type === 'audioVisual' && element.visibility)
      .map((element) => element.channelId),
  );
  return project.audioMixer.channels
    .filter((channel) => channelAudibleInScene(channel, enabled))
    .map((channel) => {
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
  const db = reading?.rmsDb ?? -60;
  return {
    value: normalizeLevelDb(db),
    peak: normalizeLevelDb(reading?.peakDb ?? -60),
    readout: String(Math.round(db)),
  };
});

const overlayMeter = computed(() => {
  const reading = audioEngine.levels.overlay;
  const db = reading?.rmsDb ?? -60;
  return {
    value: normalizeLevelDb(db),
    peak: normalizeLevelDb(reading?.peakDb ?? -60),
    readout: String(Math.round(db)),
  };
});

watch(
  [
    () => store.activeScene,
    () => store.project?.settings.outputProfile,
    isReady,
    screenStreamRevision,
    bridgePreviewRevision,
    // A file picked for an animation, video or image arrives after the element is in the document.
    assetSessionRevision,
    // A camera error, a lost camera or a failed name match changes the camera's caption.
    () => bridge.sourceErrors,
    () => bridge.devices,
    cameraMatchIssues,
  ],
  ([scene, , ready]) => {
    if (scene && ready) {
      void compositionEngine.render(scene);
    }
  },
);

/** The first paint can run before Inter and Roboto finish loading. Measure again once they have. */
onMounted(() => {
  const readPace = (): void => {
    creatorPace.value = compositionEngine.readCreatorPace();
  };
  readPace();
  paceTimer = setInterval(readPace, 500);
  void document.fonts.load('400 16px Inter');
  void document.fonts.load('400 16px Roboto');
  void document.fonts.ready.then(() => {
    const scene = store.activeScene;
    if (scene && isReady.value) {
      void compositionEngine.render(scene);
    }
  });
});

onBeforeUnmount(() => {
  if (paceTimer) {
    clearInterval(paceTimer);
  }
});
</script>

<template>
  <div
    class="p-xx-lg gap-xx-lg focus-visible:ring-accent relative flex h-full min-h-0 flex-col overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset"
    data-scene-preview
    tabindex="0"
    @pointerdown="onPreviewPointerDown"
  >
    <span
      class="sr-only"
      aria-hidden="true"
    >
      <span class="program-typeface">Ag</span>
      <span class="program-typeface-roboto">Ag</span>
    </span>
    <div class="gap-md flex shrink-0 flex-wrap items-baseline justify-between">
      <div class="gap-tiny flex min-w-0 flex-col">
        <span class="text-label text-on-surface-dim font-mono uppercase">
          {{ resolutionLabel }}
        </span>
        <span class="text-label text-on-surface-dim font-mono uppercase tabular-nums">
          {{ clockLabel }}
        </span>
        <h1 class="text-title text-on-surface truncate font-sans font-light">
          {{ activeScene?.name ?? '—' }}
        </h1>
      </div>
      <div class="gap-md flex items-center">
        <BaseStatusBadge
          :state="programBadge.state"
          :label="programBadge.label"
          live
        />
        <BaseIconRail
          v-if="programAvailable"
          :model-value="layout"
          :items="layoutItems"
          class="flex-row"
          :aria-label="t('studio.preview.layout.label')"
          @update:model-value="setLayout"
        />
      </div>
    </div>

    <div
      ref="panel"
      class="gap-md relative flex min-h-0 w-full flex-1"
      data-monitor-layout
      :data-layout="programAvailable ? layout : 'preview'"
    >
      <div
        :class="paneClass('preview')"
        :style="paneStyle('preview')"
        data-monitor-pane="preview"
      >
        <BaseFrame
          :active="Boolean(activeScene)"
          :tone="editingProgram ? 'error' : 'accent'"
          corners="all"
          class="relative max-h-full max-w-full bg-transparent p-0"
          :style="frameStyle"
        >
          <PreviewSignalField />
          <ProgramTally
            v-if="editingProgram"
            class="top-x-sm left-x-sm pointer-events-none absolute z-10"
            :label="programOnAir ? t('studio.preview.onAir') : t('studio.scene.pgm')"
            :on-air="programOnAir"
            :title="programOnAir ? t('studio.preview.onAir') : t('studio.preview.onProgram')"
          />
          <div
            ref="host"
            class="absolute inset-0 overflow-hidden"
            :class="{ invisible: !store.activeScene }"
            data-composition-host
          />
          <SceneBrowserFrames
            v-if="!showPlaceholder"
            :host="host"
          />
          <span
            v-if="showPlaceholder"
            class="text-body-sm text-on-surface-dim pointer-events-none absolute inset-0 flex items-center justify-center font-sans"
          >
            {{ t('studio.preview.placeholder') }}
          </span>
          <span
            v-if="renderFailed"
            class="text-body-x-sm text-on-surface-dim px-xxx-sm py-tiny absolute inset-x-0 bottom-0 font-sans"
            :title="lastError?.kind === 'render-failed' ? lastError.message : undefined"
          >
            {{ t('studio.preview.renderFailed') }}
          </span>
          <SceneTransformOverlay
            v-if="!showPlaceholder"
            :host="host"
          />
        </BaseFrame>
        <MonitorInsetControls
          v-if="slots.inset === 'preview'"
          @swap="swapped = !swapped"
          @move="moveInsetBy"
          @resize="resizeInsetBy"
          @settle="storeInset"
        />
      </div>

      <div
        v-if="showsPane('program')"
        :class="paneClass('program')"
        :style="paneStyle('program')"
        data-monitor-pane="program"
      >
        <ProgramMonitor
          :size="slots.inset === 'program' ? 'inset' : 'main'"
          :aspect="aspectValue"
        />
        <MonitorInsetControls
          v-if="slots.inset === 'program'"
          @swap="swapped = !swapped"
          @move="moveInsetBy"
          @resize="resizeInsetBy"
          @settle="storeInset"
        />
      </div>
    </div>

    <section class="border-line gap-xxxx-lg pt-md flex shrink-0 flex-wrap items-end border-t">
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

      <div class="gap-x-sm ml-auto flex flex-wrap">
        <BaseMetric
          :label="t('studio.preview.metrics.fps')"
          :unit="t('studio.preview.metrics.fpsUnit')"
          :value="null"
        />
        <BaseMetric
          :label="t('studio.preview.metrics.bitrate')"
          :unit="t('studio.preview.metrics.bitrateUnit')"
          :value="null"
        />
        <BaseMetric
          :label="t('studio.preview.metrics.latency')"
          :unit="t('studio.preview.metrics.latencyUnit')"
          :value="null"
        />
        <BaseMetric
          :label="t('studio.preview.metrics.link')"
          :value="null"
        />
      </div>
    </section>
  </div>
</template>
