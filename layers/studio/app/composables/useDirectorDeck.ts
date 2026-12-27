import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { directorBarView } from '../application/director-bar-view';
import { directorDeckView, EMPTY_DECK_VIEW } from '../application/director-deck-view';
import { programView } from '../application/program-view';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { useDirector } from './useDirector';

/** The director desk: the bar view, the desk view and a clock, for one mounted component. */
export function useDirectorDeck() {
  const director = useDirector();
  const bridge = useBridgeConnectionStore();
  const store = useStudioSessionStore();
  const { locale } = useI18n();
  const now = ref(Date.now());

  const onAir = computed(() => {
    const project = store.project;
    if (!project) {
      return false;
    }
    const program = programView(bridge.state, project.scenes, store.activeSceneId);
    return program.kind === 'scene' && program.onAir;
  });

  const bar = computed(() => {
    const project = store.project;
    if (!project) {
      return null;
    }
    return directorBarView({
      availability: director.availability.value,
      state: director.state.value,
      plugins: director.plugins.value,
      project,
      locale: locale.value,
      programSceneId: director.programSceneId.value,
      onAir: onAir.value,
      nowMs: now.value,
    });
  });

  const deck = computed(() => {
    const project = store.project;
    if (!project || !bar.value) {
      return EMPTY_DECK_VIEW;
    }
    return directorDeckView({
      bar: bar.value,
      project,
      nowMs: now.value,
      keepsAuto: director.keepsAuto.value,
      canPick: director.canPick.value,
    });
  });

  /** 10 ticks a second while auto runs (the countdown shows tenths), otherwise once a second. */
  const fast = computed(() => bar.value?.status === 'auto' && !bar.value.paused);
  let timer: ReturnType<typeof setInterval> | null = null;
  const stop = () => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
  const start = () => {
    stop();
    timer = setInterval(
      () => {
        now.value = Date.now();
      },
      fast.value ? 100 : 1000,
    );
  };
  onMounted(start);
  watch(fast, () => {
    if (timer !== null) {
      start();
    }
  });
  onBeforeUnmount(stop);

  return { ...director, bar, deck, bridgeVersion: computed(() => bridge.bridgeVersion) };
}
