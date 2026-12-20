<script setup lang="ts">
import { toStudioPlanModel } from '../../application/studio-plan-model';
import type { StudioPlanRenderer } from '../../infrastructure/three/studio-plan-renderer';
import { rgbTripletToHex, type StudioPlanColors } from '../../infrastructure/three/three-colors';
import { useStudioSessionStore } from '../../store/studio-session.store';

const props = defineProps<{ view: 'perspective' | 'top'; showGrid: boolean; showCones: boolean }>();

const { t } = useI18n();
const store = useStudioSessionStore();

const host = ref<HTMLElement | null>(null);
const webglMissing = ref(false);
let renderer: StudioPlanRenderer | null = null;
let disposed = false;

/** Written here, in a `.vue` file, so that Tailwind finds the classes. */
const labelClass = 'text-label font-mono uppercase text-on-surface-dim whitespace-nowrap';

const model = computed(() =>
  toStudioPlanModel(store.studio, store.studioSelection, { showGrid: props.showGrid, showCones: props.showCones }),
);

function readColors(): StudioPlanColors | null {
  const style = getComputedStyle(document.documentElement);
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

onMounted(async () => {
  const colors = readColors();
  if (!colors || !host.value) {
    return;
  }
  const { createStudioPlanRenderer } = await import('../../infrastructure/three/studio-plan-renderer');
  if (disposed || !host.value) {
    return;
  }
  try {
    renderer = createStudioPlanRenderer({
      host: host.value,
      colors,
      labelClass,
      callbacks: {
        select: (ref) => store.selectStudioItem(ref),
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
  disposed = true;
  renderer?.dispose();
  renderer = null;
});

watch(model, (next) => renderer?.update(next));
watch(
  () => props.view,
  (next) => renderer?.setView(next),
);
</script>

<template>
  <div
    ref="host"
    class="relative size-full overflow-hidden"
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
</template>
