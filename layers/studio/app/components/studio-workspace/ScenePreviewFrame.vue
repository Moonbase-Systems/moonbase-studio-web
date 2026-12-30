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
  pictureMinHeight,
  resizeInset,
} from '../../application/monitor-layout';
import { programView } from '../../application/program-view';
import { noteEditorCanvasShown } from '../../composables/useBridgeSourcePreviews';
import { useBroadcastReadout } from '../../composables/useBroadcastReadout';
import { cameraMatchIssues } from '../../composables/useCameraDeviceMatching';
import { useStudioCompositionEngine } from '../../composables/useCompositionEngine';
import { useFrameClocks } from '../../composables/useFrameClocks';
import { useTourPreparation } from '../../composables/useTourPreparation';
import { assetSessionRevision } from '../../infrastructure/assets/asset-session';
import { bridgePreviewRevision } from '../../infrastructure/bridge/bridge-preview-feed';
import { programFonts } from '../../infrastructure/fonts/program-fonts';
import { outputFrame } from '../../models/output-profile.domain';
import { sourcePreviewFrameRate } from '../../models/project-frame-rates';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { ProgramTally } from '../program-tally';
import { screenStreamRevision } from '../properties-inspector/screen-preview-stream';
import MonitorInsetControls from './MonitorInsetControls.vue';
import PreviewMixerMeters from './PreviewMixerMeters.vue';
import PreviewSignalField from './PreviewSignalField.vue';
import ProgramMonitor from './ProgramMonitor.vue';
import SceneBrowserFrames from './SceneBrowserFrames.vue';
import SceneTransformOverlay from './SceneTransformOverlay.vue';

const store = useStudioSessionStore();
const { t } = useI18n();
const compositionEngine = useStudioCompositionEngine();
const clocks = useFrameClocks();
const { host, isReady, lastError } = compositionEngine;

const activeScene = computed(() => store.activeScene ?? undefined);
const bridge = useBridgeConnectionStore();
const { view: broadcast, fpsText, bitrateText, lostText } = useBroadcastReadout();
/** Nothing to say about the link before the stream starts. */
const linkText = computed(() => {
  const { link } = broadcast.value;
  return link === 'idle' || link === 'offline' ? null : t(`studio.plan.broadcast.linkState.${link}`);
});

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

// Bridge previews pause while the editor pane is not on screen, also behind the studio plan.
watch(
  () => showsPane('preview') && store.workspaceView === 'editor',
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

useTourPreparation('preview-shown', () => {
  if (!showsPane('preview')) {
    layout.value = 'pip';
  }
});
useTourPreparation('program-shown', () => {
  if (programAvailable.value && !showsPane('program')) {
    layout.value = 'pip';
  }
});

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

/** The mixer and the readouts below give way first; the picture keeps a size one can work on. */
const panelStyle = computed(() => ({ minHeight: `${pictureMinHeight(aspectValue.value)}rem` }));

/** Four readouts in one row; where they do not fit at their full width they get narrower, then two in a row. */
const readoutsClass =
  'gap-x-sm ml-auto flex flex-wrap [@container(max-width:57.9rem)]:grid [@container(max-width:57.9rem)]:w-full [@container(max-width:49.9rem)]:grid-cols-2 [@container(min-width:50rem)_and_(max-width:57.9rem)]:grid-cols-4';
const readoutClass = '[@container(max-width:57.9rem)]:px-x-sm [@container(max-width:57.9rem)]:min-w-0';
/** The link is a word, longer than the numbers: smaller in a narrow column, so it stays in its tile. */
const linkReadoutClass = `${readoutClass} [@container(max-width:57.9rem)]:[&>span:last-child]:text-body-sm`;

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

watch(
  [
    () => store.activeScene,
    () => store.project?.settings.outputProfile,
    isReady,
    screenStreamRevision,
    bridgePreviewRevision,
    // A file picked for an animation, video or image arrives after the element is in the document.
    assetSessionRevision,
    // A font file can arrive after the first picture.
    programFonts.revision,
    // A camera error, a lost camera or a failed name match changes the camera's caption.
    () => bridge.sourceErrors,
    () => bridge.devices,
    // What a screen source means depends on the Bridge: one picked on another system says so.
    () => bridge.isSessionUsable,
    () => bridge.canPickScreen,
    () => bridge.canCaptureScreens,
    cameraMatchIssues,
  ],
  ([scene, , ready]) => {
    if (scene && ready) {
      void compositionEngine.render(scene);
    }
  },
);

onMounted(() => {
  const readPace = (): void => {
    creatorPace.value = compositionEngine.readCreatorPace();
  };
  readPace();
  paceTimer = setInterval(readPace, 500);
});

onBeforeUnmount(() => {
  if (paceTimer) {
    clearInterval(paceTimer);
  }
});
</script>

<template>
  <div
    class="p-xx-lg gap-xx-lg focus-visible:ring-accent relative flex h-full min-h-0 flex-col overflow-y-auto overflow-x-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset"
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
      <div class="gap-x-md gap-y-xxx-sm flex min-w-0 flex-wrap items-center">
        <BaseStatusBadge
          :state="programBadge.state"
          :label="programBadge.label"
          class="min-w-0"
          live
        />
        <BaseIconRail
          v-if="programAvailable"
          :model-value="layout"
          :items="layoutItems"
          class="flex-row"
          :aria-label="t('studio.preview.layout.label')"
          data-tour="monitor-layout"
          @update:model-value="setLayout"
        />
      </div>
    </div>

    <div
      ref="panel"
      class="gap-md relative flex w-full flex-1"
      :style="panelStyle"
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
          data-tour="preview"
        >
          <!-- The picture of the broadcast stands on black in both themes. The overlay below keeps the theme of the page: its outlines also run outside the picture. -->
          <div
            class="theme-dark bg-surface absolute inset-0"
            aria-hidden="true"
          />
          <PreviewSignalField />
          <ProgramTally
            v-if="editingProgram"
            class="theme-dark top-x-sm left-x-sm pointer-events-none absolute z-10"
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
            class="theme-dark text-body-sm text-on-surface-dim pointer-events-none absolute inset-0 flex items-center justify-center font-sans"
          >
            {{ t('studio.preview.placeholder') }}
          </span>
          <span
            v-if="renderFailed"
            class="theme-dark text-body-x-sm text-on-surface-dim px-xxx-sm py-tiny absolute inset-x-0 bottom-0 font-sans"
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

    <!-- In a short window this part scrolls. When not even its least height fits, the whole panel does. -->
    <section class="border-line min-h-key flex flex-col border-t">
      <!-- The side padding leaves room for the focus rings, which a scrolled box would cut off. -->
      <div
        class="gap-xxxx-lg pt-md -mx-tiny px-tiny flex min-h-0 flex-wrap items-end overflow-y-auto [container-type:inline-size]"
      >
        <PreviewMixerMeters />

        <div :class="readoutsClass">
          <BaseMetric
            :class="readoutClass"
            :label="t('studio.preview.metrics.fps')"
            :unit="t('studio.preview.metrics.fpsUnit')"
            :value="broadcast.fps === null ? null : fpsText"
          />
          <BaseMetric
            :class="readoutClass"
            :label="t('studio.preview.metrics.bitrate')"
            :unit="t('studio.preview.metrics.bitrateUnit')"
            :value="broadcast.bitrateMbps === null ? null : bitrateText"
          />
          <BaseMetric
            :class="readoutClass"
            :label="t('studio.preview.metrics.lost')"
            :unit="t('studio.preview.metrics.lostUnit')"
            :value="broadcast.lostPercent === null ? null : lostText"
          />
          <BaseMetric
            :class="linkReadoutClass"
            :label="t('studio.preview.metrics.link')"
            :value="linkText"
          />
        </div>
      </div>
    </section>
  </div>
</template>
