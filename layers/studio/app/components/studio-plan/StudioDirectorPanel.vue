<script setup lang="ts">
import { directorBarView } from '../../application/director-bar-view';
import { programView } from '../../application/program-view';
import { useDirector } from '../../composables/useDirector';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import StudioDirectorBar from './StudioDirectorBar.vue';

const bridge = useBridgeConnectionStore();
const store = useStudioSessionStore();
const { availability, state, programSceneId, pending, modeFailed, setMode } = useDirector();

const now = ref(Date.now());
let timer: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  timer = setInterval(() => {
    now.value = Date.now();
  }, 1000);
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

const view = computed(() => {
  const project = store.project;
  if (!project) {
    return null;
  }
  return directorBarView({
    availability: availability.value,
    state: state.value,
    project,
    programSceneId: programSceneId.value,
    onAir: onAir.value,
    nowMs: now.value,
  });
});
</script>

<template>
  <StudioDirectorBar
    v-if="view"
    :view="view"
    :pending="pending"
    :mode-failed="modeFailed"
    :bridge-version="bridge.bridgeVersion"
    @set-mode="setMode"
  />
</template>
