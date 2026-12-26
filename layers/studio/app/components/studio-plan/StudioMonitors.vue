<script setup lang="ts">
import { programView } from '../../application/program-view';
import {
  type MonitorNext,
  monitorNextOf,
  nextPreviewSource,
  type ProgramMonitorView,
  programMonitorView,
} from '../../application/studio-monitors-view';
import { useDirector } from '../../composables/useDirector';
import { useDirectorDeck } from '../../composables/useDirectorDeck';
import { useMonitorPlaying } from '../../composables/useMonitorPlaying';
import { useScenePreview } from '../../composables/useScenePreview';
import { outputFrame } from '../../models/output-profile.domain';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import ProgramMonitor from '../studio-workspace/ProgramMonitor.vue';
import { planCaptionClass } from './studio-plan-classes';
import StudioMonitorFrame from './StudioMonitorFrame.vue';

const { t, locale } = useI18n();
const bridge = useBridgeConnectionStore();
const store = useStudioSessionStore();
const config = useRuntimeConfig();
const { state, programSceneId } = useDirector();

// A quarter of a second, so the countdown of the next scene moves in tenths.
const now = ref(Date.now());
let timer: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  timer = setInterval(() => {
    now.value = Date.now();
  }, 250);
});
onBeforeUnmount(() => {
  if (timer !== null) {
    clearInterval(timer);
  }
});

const onAir = computed(() => {
  const project = store.project;
  if (!project) {
    return false;
  }
  const program = programView(bridge.state, project.scenes, store.activeSceneId);
  return program.kind === 'scene' && program.onAir;
});

const program = computed<ProgramMonitorView | null>(() => {
  const project = store.project;
  if (!project) {
    return null;
  }
  return programMonitorView({
    connected: bridge.isOnline,
    sessionUsable: bridge.isSessionUsable,
    canPreviewProgram: bridge.canPreviewProgram,
    onAir: onAir.value,
    programSceneId: programSceneId.value,
    decision: state.value?.decision ?? null,
    project,
    nowMs: now.value,
  });
});

// Part K2 computes the next scene for the desk; the monitor only words it.
const { deck } = useDirectorDeck();
const next = computed<MonitorNext | null>(() => monitorNextOf(deck.value));
const root = ref<HTMLElement | null>(null);
const { playing } = useMonitorPlaying(root);
const { told } = useScenePreview(next, playing);

// No scene in the address: a new one would close the stream with every change of the next scene.
const streamUrl = computed(() => {
  const url = new URL('/preview.mjpeg', String(config.public.bridgeUrl));
  // Bridge allows 10 frames a second and 640 pixels at most.
  url.searchParams.set('fps', '10');
  url.searchParams.set('width', '640');
  return url.toString();
});
const source = computed(() =>
  nextPreviewSource({
    connected: bridge.isOnline,
    sessionUsable: bridge.isSessionUsable,
    canPreviewScene: bridge.canPreviewScene,
    playing: playing.value,
    next: next.value,
    programSceneId: programSceneId.value,
    streamUrl: streamUrl.value,
  }),
);

// The picture goes away (monitor unseen, Bridge gone, next scene on Program): close the stream.
// Removing the element may not close it in every browser. Dropping the address does.
const nextImage = ref<HTMLImageElement | null>(null);
const closeStream = () => nextImage.value?.removeAttribute('src');
// Runs before the DOM changes: `nextImage` is still the element being removed.
// A new scene is a new element and a new connection: the old one still holds the picture of the scene before.
const streamKey = computed(() => (source.value.kind === 'stream' ? `${source.value.url} ${told.value}` : null));
// The first picture takes a moment (Bridge is told the scene, then draws it). Until it is there, and
// while Bridge still draws another scene, the monitor shows the name.
const loadedKey = ref<string | null>(null);
const pictureShown = computed(
  () => streamKey.value !== null && loadedKey.value === streamKey.value && told.value === next.value?.sceneId,
);
watch(streamKey, () => {
  loadedKey.value = null;
  closeStream();
});
onBeforeUnmount(closeStream);

const aspect = computed(() => {
  const frame = outputFrame(store.project);
  return frame.width / frame.height;
});

const oneDecimal = computed(
  () => new Intl.NumberFormat(locale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
);

const secondsText = (seconds: number) =>
  seconds < 60
    ? t('studio.plan.monitors.caption.seconds', { s: seconds })
    : t('studio.plan.monitors.caption.minutes', {
        m: Math.floor(seconds / 60),
        s: String(seconds % 60).padStart(2, '0'),
      });

const shotText = (shot: 'close' | 'medium' | 'wide' | null) => (shot ? t(`studio.plan.shot.${shot}`) : null);

const waitText = (wait: MonitorNext['wait']) => {
  switch (wait.kind) {
    case 'in':
      return t('studio.plan.monitors.caption.switchIn', { seconds: oneDecimal.value.format(wait.ms / 1000) });
    case 'announced':
      return t('studio.plan.monitors.caption.announced');
    case 'manual':
      return t('studio.plan.monitors.caption.manual');
    default:
      return t('studio.plan.monitors.caption.waitsForResume');
  }
};

const nextCaption = computed(() => {
  const value = next.value;
  if (!value) {
    return t('studio.plan.monitors.caption.noNext');
  }
  return [shotText(value.shot), waitText(value.wait)].filter(Boolean).join(' · ');
});

const nextName = computed(() => {
  const value = next.value;
  if (!value) {
    return '—';
  }
  return value.name ?? t('studio.plan.monitors.caption.unknownScene');
});

const nextNote = computed(() => {
  const current = source.value;
  if (current.kind !== 'placeholder' || current.reason === 'no-scene' || current.reason === 'idle') {
    return null;
  }
  return t(`studio.plan.monitors.nextNote.${current.reason === 'offline' ? 'offline' : 'needsBridge'}`);
});

const nextStateWord = computed(() =>
  t(pictureShown.value ? 'studio.plan.monitors.state.preview' : 'studio.plan.monitors.state.noPicture'),
);
const nextStateClass = computed(() => (pictureShown.value ? 'text-on-surface' : 'text-on-surface-dim'));

const programStateWord = computed(() => {
  switch (program.value?.state) {
    case 'on-air':
      return t('studio.plan.monitors.state.onAir');
    case 'off-air':
      return t('studio.plan.monitors.state.offAir');
    default:
      return t('studio.plan.monitors.state.noPicture');
  }
});
const programStateClass = computed(() => {
  switch (program.value?.state) {
    case 'on-air':
      return 'text-accent';
    case 'off-air':
      return 'text-on-surface';
    default:
      return 'text-on-surface-dim';
  }
});

const programName = computed(() => {
  const scene = program.value?.scene;
  if (!scene) {
    return '—';
  }
  return scene.name ?? t('studio.plan.monitors.caption.unknownScene');
});

const programCaption = computed(() => {
  const scene = program.value?.scene;
  if (!scene) {
    return t('studio.plan.monitors.caption.noScene');
  }
  const parts = [
    scene.outsideDirector ? t('studio.plan.monitors.caption.outsideDirector') : shotText(scene.shot),
    scene.seconds === null ? null : secondsText(scene.seconds),
  ];
  // Beside a picture the scene has no name of its own on the monitor, so the caption carries it.
  if (program.value?.picture) {
    parts.unshift(scene.name ?? t('studio.plan.monitors.caption.unknownScene'));
  }
  return parts.filter(Boolean).join(' · ');
});
</script>

<template>
  <section
    ref="root"
    :aria-label="t('studio.plan.monitors.label')"
    class="gap-md grid grid-cols-2"
    data-studio-monitors
  >
    <template v-if="program">
      <StudioMonitorFrame
        :label="t('studio.plan.monitors.next')"
        :state="nextStateWord"
        :state-class="nextStateClass"
        :active="false"
      >
        <div
          v-if="!pictureShown"
          class="gap-tiny flex size-full min-w-0 flex-col items-center justify-center text-center"
        >
          <span class="text-body-lg min-[1780px]:text-title text-on-surface-dim max-w-full truncate font-light">{{
            nextName
          }}</span>
          <span
            v-if="nextNote"
            :class="[planCaptionClass, 'hidden min-[1780px]:inline']"
          >
            {{ nextNote }}
          </span>
        </div>
        <img
          v-if="source.kind === 'stream'"
          ref="nextImage"
          :key="streamKey ?? ''"
          :src="source.url"
          alt=""
          :class="['absolute inset-0 block size-full bg-black object-contain', pictureShown ? '' : 'opacity-0']"
          @load="loadedKey = streamKey"
        />
        <template #caption>{{ nextCaption }}</template>
      </StudioMonitorFrame>
      <StudioMonitorFrame
        :label="t('studio.plan.monitors.program')"
        :state="programStateWord"
        :state-class="programStateClass"
        :active="program.state === 'on-air'"
        announce
      >
        <ProgramMonitor
          v-if="program.picture"
          size="inset"
          :aspect="aspect"
          :tally="false"
        />
        <div
          v-else
          class="gap-tiny flex size-full min-w-0 flex-col items-center justify-center text-center"
        >
          <span class="text-body-lg min-[1780px]:text-title text-on-surface max-w-full truncate font-light">{{
            programName
          }}</span>
          <span
            v-if="program.note"
            :class="[planCaptionClass, 'hidden min-[1780px]:inline']"
          >
            {{ t(`studio.plan.monitors.programNote.${program.note}`) }}
          </span>
        </div>
        <template #caption>{{ programCaption }}</template>
      </StudioMonitorFrame>
    </template>
  </section>
</template>
