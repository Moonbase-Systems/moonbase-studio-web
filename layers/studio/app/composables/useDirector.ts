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
import type { DirectorMode, DirectorStatePayload } from '../models/bridge/contract.generated';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../store/bridge-project-sync.store';
import { useStudioSessionStore } from '../store/studio-session.store';

/** Provided only by /dev/studio-plan?director=demo: a director without Bridge, for screenshots. */
export const DIRECTOR_PREVIEW_KEY: InjectionKey<Ref<DirectorStatePayload>> = Symbol('director-preview');

/** The director as the bar and the options see it: what Bridge says, or the preview, and the way to ask for a mode. */
export function useDirector() {
  const bridge = useBridgeConnectionStore();
  const store = useStudioSessionStore();
  const projectSync = useBridgeProjectSyncStore();
  const preview = inject(DIRECTOR_PREVIEW_KEY, null);

  const availability = computed<DirectorAvailability>(() =>
    preview ? 'ready' : directorAvailability(bridge.state, store.project?.id ?? null),
  );
  const state = computed(() => (preview ? preview.value : bridge.director));
  const programSceneId = computed(() => (preview ? (preview.value.decision?.sceneId ?? null) : bridge.programSceneId));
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
      preview.value = previewWithMode(preview.value, mode);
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
      preview.value = previewWithPick(preview.value, sceneId, evaluated, new Date().toISOString());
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
      preview.value = previewWithPause(preview.value);
      return;
    }
    // The mode stays `auto`; `pending` only blocks the other director buttons until Bridge answers.
    pending.value = 'auto';
    const result = await bridge.pauseDirector();
    pending.value = null;
    pauseFailed.value = !result.ok;
  }

  /** The demo page shows the director without Bridge: its face row is on too. */
  const isPreview = preview !== null;

  return {
    availability,
    state,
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
  };
}
