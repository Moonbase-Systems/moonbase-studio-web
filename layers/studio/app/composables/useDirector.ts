import type { InjectionKey, Ref } from 'vue';
import { computed, inject, ref } from 'vue';

import {
  bridgePausesDirector,
  type DirectorAvailability,
  directorAvailability,
  evaluatedSceneIds,
  pickKeepsAuto,
  previewWithMode,
  previewWithPause,
  previewWithPick,
} from '../application/director-bar-view';
import type {
  DirectorMode,
  DirectorPluginsStatePayload,
  DirectorStatePayload,
} from '../models/bridge/contract.generated';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../store/bridge-project-sync.store';
import { useStudioSessionStore } from '../store/studio-session.store';

/** A director without Bridge: what `director.state` and `director.plugins.state` would say. */
export type DirectorPreview = {
  state: DirectorStatePayload;
  plugins: DirectorPluginsStatePayload;
  /** The scene on Program while the state has no decision. */
  programSceneId?: string;
};

/** Provided only by /dev/studio-plan?director=…, for screenshots. */
export const DIRECTOR_PREVIEW_KEY: InjectionKey<Ref<DirectorPreview>> = Symbol('director-preview');

/** The director as the bar and the options see it: what Bridge says, or the preview, and the way to ask for a mode. */
export function useDirector() {
  const bridge = useBridgeConnectionStore();
  const store = useStudioSessionStore();
  const projectSync = useBridgeProjectSyncStore();
  const preview = inject(DIRECTOR_PREVIEW_KEY, null);

  const availability = computed<DirectorAvailability>(() =>
    preview ? 'ready' : directorAvailability(bridge.state, store.project?.id ?? null),
  );
  const state = computed(() => (preview ? preview.value.state : bridge.director));
  const plugins = computed(() => (preview ? preview.value.plugins : bridge.directorPlugins));
  const programSceneId = computed(() =>
    preview ? (preview.value.state.decision?.sceneId ?? preview.value.programSceneId ?? null) : bridge.programSceneId,
  );
  const setPreviewState = (next: DirectorStatePayload) => {
    preview!.value = { ...preview!.value, state: next };
  };
  const pending = ref<DirectorMode | null>(null);
  const modeFailed = ref(false);
  const pauseFailed = ref(false);

  async function setMode(mode: DirectorMode) {
    if (pending.value) {
      return;
    }
    modeFailed.value = false;
    pauseFailed.value = false;
    if (preview) {
      setPreviewState(previewWithMode(preview.value.state, mode));
      return;
    }
    pending.value = mode;
    const result = await bridge.setDirectorMode(mode);
    pending.value = null;
    modeFailed.value = !result.ok;
  }

  /** Bridge keeps auto on a pick (1.17), or the demo page. Picks the hint and the names of the rockets. */
  const keepsAuto = computed(() => preview !== null || pickKeepsAuto(bridge.state));
  /** A pick can go out: Bridge runs this tab's document (same rule as the "PGM" button of the scene list). */
  const canPick = computed(() => preview !== null || (availability.value === 'ready' && projectSync.inSync));
  const picking = ref<string | null>(null);
  const pickFailed = ref(false);

  /** Puts a scene on Program and keeps auto (1.17). The one way the desk and the scene keys (part K8) switch. */
  async function pickScene(sceneId: string) {
    if (!canPick.value || picking.value !== null || sceneId === programSceneId.value) {
      return;
    }
    pickFailed.value = false;
    pauseFailed.value = false;
    if (preview) {
      const evaluated = store.project ? evaluatedSceneIds(store.project).includes(sceneId) : false;
      setPreviewState(previewWithPick(preview.value.state, sceneId, evaluated, new Date().toISOString()));
      return;
    }
    picking.value = sceneId;
    const result = await bridge.send('program.setScene', { sceneId, keepAuto: true });
    picking.value = null;
    pickFailed.value = !result.ok;
  }

  /** Bridge pauses auto on its own (`director.pause`, contract 1.18), or the demo page. */
  const pauseSupported = computed(
    () => preview !== null || (availability.value === 'ready' && bridgePausesDirector(bridge.state)),
  );

  async function pause() {
    if (!pauseSupported.value || pending.value !== null) {
      return;
    }
    pauseFailed.value = false;
    if (preview) {
      setPreviewState(previewWithPause(preview.value.state));
      return;
    }
    // The mode stays `auto`; `pending` only blocks the other director buttons until Bridge answers.
    pending.value = 'auto';
    const result = await bridge.pauseDirector();
    pending.value = null;
    pauseFailed.value = !result.ok;
  }

  const cancelling = ref(false);
  const cancelFailed = ref(false);

  /** Cancels the announced cut (`director.cancelNext`). The board changes with the next `director.state`. */
  async function cancelNext(id: string) {
    if (cancelling.value) {
      return;
    }
    cancelFailed.value = false;
    if (preview) {
      setPreviewState({ ...preview.value.state, next: null });
      return;
    }
    cancelling.value = true;
    const result = await bridge.cancelDirectorNext(id);
    cancelling.value = false;
    cancelFailed.value = !result.ok;
  }

  const restartFailed = ref(false);

  async function restart() {
    restartFailed.value = false;
    if (preview) {
      const { state: shown, plugins: list } = preview.value;
      preview.value = {
        state: { ...shown, failed: false },
        plugins: {
          ...list,
          plugins: list.plugins.map((plugin) =>
            plugin.id === list.selected?.id ? { ...plugin, state: 'running', error: null } : plugin,
          ),
        },
      };
      return;
    }
    restartFailed.value = !(await bridge.restartDirectorPlugin()).ok;
  }

  const isPreview = preview !== null;

  return {
    availability,
    state,
    plugins,
    programSceneId,
    pending,
    modeFailed,
    setMode,
    isPreview,
    keepsAuto,
    canPick,
    picking,
    pickFailed,
    pickScene,
    pauseSupported,
    pauseFailed,
    pause,
    cancelling,
    cancelFailed,
    cancelNext,
    restartFailed,
    restart,
  };
}
