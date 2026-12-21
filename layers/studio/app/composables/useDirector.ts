import type { InjectionKey, Ref } from 'vue';
import { computed, inject, ref } from 'vue';

import { type DirectorAvailability, directorAvailability, previewWithMode } from '../application/director-bar-view';
import type { DirectorMode, DirectorStatePayload } from '../models/bridge/contract.generated';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';

/** Provided only by /dev/studio-plan?director=demo: a director without Bridge, for screenshots. */
export const DIRECTOR_PREVIEW_KEY: InjectionKey<Ref<DirectorStatePayload>> = Symbol('director-preview');

/** The director as the bar and the options see it: what Bridge says, or the preview, and the way to ask for a mode. */
export function useDirector() {
  const bridge = useBridgeConnectionStore();
  const store = useStudioSessionStore();
  const preview = inject(DIRECTOR_PREVIEW_KEY, null);

  const availability = computed<DirectorAvailability>(() =>
    preview ? 'ready' : directorAvailability(bridge.state, store.project?.id ?? null),
  );
  const state = computed(() => (preview ? preview.value : bridge.director));
  const programSceneId = computed(() => (preview ? (preview.value.decision?.sceneId ?? null) : bridge.programSceneId));
  const pending = ref<DirectorMode | null>(null);
  const modeFailed = ref(false);

  async function setMode(mode: DirectorMode) {
    if (pending.value) {
      return;
    }
    modeFailed.value = false;
    if (preview) {
      preview.value = previewWithMode(preview.value, mode);
      return;
    }
    pending.value = mode;
    const result = await bridge.setDirectorMode(mode);
    pending.value = null;
    modeFailed.value = !result.ok;
  }

  /** The demo page shows the director without Bridge: its face row is on too. */
  const isPreview = preview !== null;

  return { availability, state, programSceneId, pending, modeFailed, setMode, isPreview };
}
