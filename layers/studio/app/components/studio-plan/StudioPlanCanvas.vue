<script setup lang="ts">
import { useTheme } from '#layers/moonbase-core/app/composables/useTheme';

import type { StudioPlanRotation } from '../../application/studio-plan-gizmo';
import type { StudioPlanProjection } from '../../application/studio-plan-layout';
import { toStudioPlanModel } from '../../application/studio-plan-model';
import { roundMeters } from '../../application/studio-plan-view';
import { isDialogTarget, isEditableTarget } from '../../composables/useDocumentShortcuts';
import type { StudioPlanRenderer } from '../../infrastructure/three/studio-plan-renderer';
import { rgbTripletToHex, type StudioPlanColors } from '../../infrastructure/three/three-colors';
import type { StudioItemRef } from '../../models/editor.domain';
import type { FloorPoint } from '../../models/studio.domain';
import { useShortcutStore } from '../../store/shortcut.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import StudioPlanNavigator from './StudioPlanNavigator.vue';

const props = defineProps<{ view: StudioPlanProjection; showGrid: boolean; showCones: boolean }>();
const emit = defineEmits<{ 'update:view': [view: StudioPlanProjection] }>();

const { t } = useI18n();
const store = useStudioSessionStore();
const shortcuts = useShortcutStore();
const { theme } = useTheme();

const host = ref<HTMLElement | null>(null);
const webglMissing = ref(false);
let renderer: StudioPlanRenderer | null = null;
/** Rotation of the view camera, for the gizmo. `null` until the first frame and without WebGL. */
const rotation = shallowRef<StudioPlanRotation | null>(null);

function resetView() {
  renderer?.resetView();
}
let disposed = false;

/** Written here, in a `.vue` file, so that Tailwind finds the classes. */
const labelClass = 'text-label font-mono uppercase text-on-surface-dim whitespace-nowrap bg-surface px-tiny';

const model = computed(() =>
  toStudioPlanModel(store.studio, store.studioSelection, { showGrid: props.showGrid, showCones: props.showCones }),
);

/** Read from the host: it carries the class of the theme, so the values are new as soon as Vue has patched it. */
function readColors(element: HTMLElement): StudioPlanColors | null {
  const style = getComputedStyle(element);
  const read = (name: string) => rgbTripletToHex(style.getPropertyValue(`--color-${name}`));
  const colors = {
    surface: read('surface'),
    line: read('line'),
    onSurface: read('on-surface'),
    onSurfaceDim: read('on-surface-dim'),
    accent: read('accent'),
  };
  const missing = Object.entries(colors).filter(([, value]) => value === null);
  if (missing.length > 0) {
    console.warn(`Studio plan: unreadable colour tokens: ${missing.map(([name]) => name).join(', ')}`);
    return null;
  }
  return colors as StudioPlanColors;
}

/**
 * A drag writes through the store like a drag of a layer: the moves of one gesture are one undo
 * step (beginGesture / endGesture), and at most one write goes out per animation frame.
 */
type PendingMove =
  | { kind: 'position'; ref: StudioItemRef; position: FloorPoint }
  | { kind: 'rotation'; cameraId: string; rotationDeg: number };
let pending: PendingMove | null = null;
let pendingFrame: number | null = null;
let gestureOpen = false;

function writePending() {
  if (pendingFrame !== null) {
    cancelAnimationFrame(pendingFrame);
    pendingFrame = null;
  }
  const move = pending;
  pending = null;
  if (!move) {
    return;
  }
  if (move.kind === 'rotation') {
    store.updateStudioCamera(move.cameraId, { rotationDeg: move.rotationDeg });
    return;
  }
  const position = { x: roundMeters(move.position.x), z: roundMeters(move.position.z) };
  if (move.ref.kind === 'camera') {
    store.updateStudioCamera(move.ref.id, { position });
  } else if (move.ref.kind === 'person') {
    store.updateStudioPerson(move.ref.id, { position });
  } else {
    store.updateStudioMicrophone(move.ref.id, { position });
  }
}

function scheduleWrite(move: PendingMove) {
  pending = move;
  if (pendingFrame === null) {
    pendingFrame = requestAnimationFrame(writePending);
  }
}

function endGesture() {
  if (gestureOpen) {
    gestureOpen = false;
    store.endGesture();
  }
}

/**
 * Home resets the view of the plan. Only in the Studio view (this component lives there), not in a
 * field or a dialog, and not when a control already used Home (tabs, sliders call preventDefault).
 */
function onKeyDown(event: KeyboardEvent) {
  if (
    !renderer ||
    event.defaultPrevented ||
    event.repeat ||
    store.gestureActive ||
    isEditableTarget(event.target) ||
    isDialogTarget(event.target)
  ) {
    return;
  }
  if (!shortcuts.matchesKey(event, 'plan.resetView')) {
    return;
  }
  event.preventDefault();
  resetView();
}

onMounted(async () => {
  window.addEventListener('keydown', onKeyDown);
  if (!host.value || !readColors(host.value)) {
    return;
  }
  const { createStudioPlanRenderer } = await import('../../infrastructure/three/studio-plan-renderer');
  // Read again: the theme can change while the module loads.
  const colors = host.value && readColors(host.value);
  if (disposed || !host.value || !colors) {
    return;
  }
  try {
    renderer = createStudioPlanRenderer({
      host: host.value,
      colors,
      labelClass,
      callbacks: {
        select: (ref) => store.selectStudioItem(ref),
        dragStart: () => {
          gestureOpen = true;
          store.beginGesture();
        },
        dragMove: (ref, position) => scheduleWrite({ kind: 'position', ref, position }),
        rotateMove: (cameraId, rotationDeg) => scheduleWrite({ kind: 'rotation', cameraId, rotationDeg }),
        viewChange: (next) => {
          rotation.value = next;
        },
        dragEnd: () => {
          writePending();
          endGesture();
        },
      },
    });
  } catch (error) {
    console.warn('Studio plan: no WebGL', error);
    webglMissing.value = true;
    return;
  }
  renderer.update(model.value);
  renderer.setView(props.view);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
  disposed = true;
  // A gesture cut short by leaving the view keeps what was done, as one step.
  writePending();
  endGesture();
  renderer?.dispose();
  renderer = null;
});

watch(model, (next) => renderer?.update(next));
watch(
  () => props.view,
  (next) => renderer?.setView(next),
);
watch(
  theme,
  () => {
    const colors = host.value && readColors(host.value);
    if (colors) {
      renderer?.setColors(colors);
    }
  },
  { flush: 'post' },
);
</script>

<template>
  <div
    class="relative size-full"
    :class="theme === 'light' ? 'theme-light' : 'theme-dark'"
  >
    <div
      ref="host"
      class="absolute inset-0 overflow-hidden"
      role="img"
      :aria-label="
        t('studio.plan.canvasLabel', {
          cameras: store.studio?.cameras.length ?? 0,
          people: store.studio?.people.length ?? 0,
          microphones: store.studio?.microphones.length ?? 0,
        })
      "
    >
      <p
        v-if="webglMissing"
        class="text-body-sm text-on-surface-dim p-md"
      >
        {{ t('studio.plan.webglMissing') }}
      </p>
    </div>
    <!-- A sibling of the image, not a child: the children of an image are not interactive for a screen reader. -->
    <StudioPlanNavigator
      v-if="rotation"
      :view="view"
      :rotation="rotation"
      class="right-x-sm top-x-sm absolute"
      @update:view="emit('update:view', $event)"
      @reset="resetView"
    />
  </div>
</template>
