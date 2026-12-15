import type { InjectionKey, Ref } from 'vue';
import { computed, inject, onMounted, onScopeDispose, provide, ref, watch } from 'vue';

import { bridgeCanPlayAsset } from '../application/bridge-asset-upload';
import { type BridgeOverlayIssue, createBridgeOverlayPort, sceneChangeFrom } from '../application/bridge-overlay-port';
import { playCueOnBus, publishOverlayCueTrace, publishOverlayPlaybackNotice } from '../application/overlay-cue-trace';
import { subscribeOverlayCues } from '../application/overlay-cues';
import type { OverlayRuntimeInstance } from '../application/overlay-playback';
import { OverlayPlaybackController, type OverlayPlaybackError } from '../application/overlay-playback-session';
import { peekOverlayAssetUrl } from '../infrastructure/audio/overlay-asset-url';
import type { Project } from '../models/project.domain';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import type { StudioAudioEngineHandle } from './useStudioAudioEngine';

export type StudioOverlayPlayback = {
  instances: Ref<readonly OverlayRuntimeInstance[]>;
  queuedCount: Ref<number>;
  error: Ref<OverlayPlaybackError | null>;
  /** Why a sound does not play on Program, while Bridge plays them. Clears itself after a while. */
  bridgeIssue: Ref<BridgeOverlayIssue | null>;
  /**
   * The scene that counts for scene policies and cues: Bridge's Program scene while Bridge plays
   * overlay sounds, the editor's scene otherwise.
   */
  sceneId: () => string | null;
  play: (soundId: string) => Promise<void>;
  /** Plays one https file from an alert on the overlay bus. A blank or unsafe URL does not start a voice. */
  playUrl: (url: string, volumeDb: number, sceneId: string | null) => Promise<void>;
  stop: (instanceId: string) => Promise<void>;
  stopAll: () => Promise<void>;
};

const StudioOverlayPlaybackKey: InjectionKey<StudioOverlayPlayback> = Symbol('studio-overlay-playback');

/** How long a note about a sound that did not reach Program stays under the meters. */
export const OVERLAY_ISSUE_HOLD_MS = 15_000;

const resolveAsset = (project: Project | null, assetId: string) => {
  const asset = project?.assets.find((item) => item.id === assetId);
  if (!asset || asset.type !== 'audio') {
    return null;
  }
  if (asset.location.kind === 'remoteUrl') {
    return { cacheKey: `${asset.id}:${asset.location.url}`, url: asset.location.url };
  }
  const url = peekOverlayAssetUrl(asset.id);
  if (!url) {
    return null;
  }
  return { cacheKey: `${asset.id}:${asset.location.key}`, url };
};

export function provideStudioOverlayPlayback(engine: StudioAudioEngineHandle): StudioOverlayPlayback {
  const store = useStudioSessionStore();
  const bridge = useBridgeConnectionStore();
  const instances = ref<readonly OverlayRuntimeInstance[]>([]);
  const queuedCount = ref(0);
  const error = ref<OverlayPlaybackError | null>(null);
  const bridgeIssue = ref<BridgeOverlayIssue | null>(null);
  let issueTimer: ReturnType<typeof setTimeout> | null = null;
  /** Instances whose end the controller is already processing, so no end is handled twice. */
  const finishing = new Set<string>();

  /** Bridge plays overlay sounds and has the project of this tab. */
  const active = computed(
    () =>
      bridge.playsOverlaySounds &&
      bridge.mixesAudio &&
      bridge.loadedProjectId !== null &&
      bridge.loadedProjectId === store.project?.id,
  );
  const playbackSceneId = () => (active.value ? (bridge.programSceneId ?? store.activeSceneId) : store.activeSceneId);

  const showIssue = (issue: BridgeOverlayIssue) => {
    bridgeIssue.value = issue;
    if (issueTimer !== null) {
      clearTimeout(issueTimer);
    }
    issueTimer = setTimeout(() => {
      issueTimer = null;
      bridgeIssue.value = null;
    }, OVERLAY_ISSUE_HOLD_MS);
  };

  const port = createBridgeOverlayPort({
    browser: {
      loadBuffer: (cacheKey, url) => engine.loadOverlayBuffer(cacheKey, url),
      start: (request) => {
        engine.startOverlayInstance({
          ...request,
          buffer: request.buffer as AudioBuffer,
        });
      },
      stop: (instanceId) => engine.stopOverlayInstance(instanceId),
      setGain: (instanceId, volumeDb, muted) => engine.setOverlayInstanceGain(instanceId, volumeDb, muted),
      retain: (keys) => engine.retainOverlayBuffers(keys),
    },
    active: () => active.value,
    bridgeCanPlay: (assetId) => bridgeCanPlayAsset(store.project?.assets.find((asset) => asset.id === assetId)),
    send: (type, payload) => bridge.send(type, payload),
    onIssue: showIssue,
    finish: (instanceId) => finishInstance(instanceId),
  });

  const controller = new OverlayPlaybackController({
    port,
    now: () => performance.now(),
    createId: () => crypto.randomUUID(),
    resolve: (assetId) => resolveAsset(store.project, assetId),
    onChange: () => {
      instances.value = [...controller.instances];
      queuedCount.value = controller.queuedCount;
    },
    onError: (code) => {
      error.value = code;
    },
  });
  /** The one place an end reaches the controller, whichever voice reported it. */
  function finishInstance(instanceId: string) {
    const overlay = store.project?.audioMixer.overlay;
    if (!overlay || finishing.has(instanceId)) {
      return;
    }
    const instance = controller.instances.find((item) => item.id === instanceId);
    const sound = overlay.sounds.find((item) => item.id === instance?.soundId);
    finishing.add(instanceId);
    void controller
      .onEnded(instanceId, overlay.sounds, overlay.maxInstances)
      .then(() => {
        if (sound) {
          publishOverlayPlaybackNotice({ at: Date.now(), soundId: sound.id, soundName: sound.name });
        }
      })
      .finally(() => {
        finishing.delete(instanceId);
      });
  }

  engine.setOverlayEndedListener((instanceId) => {
    if (port.browserEnded(instanceId)) {
      finishInstance(instanceId);
    }
  });

  const stopVoiceEnded = bridge.onVoiceEnded((event) => {
    const instanceId = port.voiceEnded(event);
    if (instanceId) {
      finishInstance(instanceId);
    }
  });
  const stopActiveWatch = watch(active, (value) => port.activeChanged(value), { flush: 'sync' });

  const playback: StudioOverlayPlayback = {
    instances,
    queuedCount,
    error,
    bridgeIssue,
    sceneId: playbackSceneId,
    play: async (soundId) => {
      const overlay = store.project?.audioMixer.overlay;
      const sound = overlay?.sounds.find((item) => item.id === soundId);
      if (!overlay || !sound) {
        return;
      }
      const outcome = await controller.play(sound, null, overlay.maxInstances);
      error.value = outcome === 'missing-bytes' || outcome === 'decode-failed' ? outcome : null;
    },
    playUrl: async (url, volumeDb, sceneId) => {
      const maxInstances = store.project?.audioMixer.overlay.maxInstances ?? 16;
      const outcome = await controller.playUrl(url, volumeDb, sceneId, maxInstances);
      error.value = outcome === 'missing-bytes' || outcome === 'decode-failed' ? outcome : null;
    },
    stop: (instanceId) => {
      const overlay = store.project?.audioMixer.overlay;
      return controller.stop(instanceId, overlay?.sounds ?? [], overlay?.maxInstances ?? 16);
    },
    stopAll: () => controller.stopAll(),
  };

  let unsubscribe = () => {};
  onMounted(() => {
    unsubscribe = subscribeOverlayCues((cue) => {
      const overlay = store.project?.audioMixer.overlay;
      if (!overlay) {
        return;
      }
      void playCueOnBus(overlay, cue, (sound) =>
        controller.play(sound, cue.sceneId ?? null, overlay.maxInstances),
      ).then((trace) => {
        publishOverlayCueTrace(trace);
      });
    });
  });

  watch(
    () => ({ active: active.value, sceneId: playbackSceneId() }),
    (next, previous) => {
      const previousSceneId = sceneChangeFrom(previous, next);
      if (!previousSceneId) {
        return;
      }
      const policy = store.project?.audioMixer.overlay.sceneChangePolicy ?? 'continue';
      void controller.applySceneChange(policy, previousSceneId);
    },
  );

  watch(
    () => store.project?.audioMixer.overlay.sounds,
    (sounds) => {
      if (sounds) {
        void controller.syncSounds(sounds);
      }
    },
    { deep: true },
  );

  onScopeDispose(() => {
    unsubscribe();
    stopVoiceEnded();
    stopActiveWatch();
    if (issueTimer !== null) {
      clearTimeout(issueTimer);
    }
    engine.setOverlayEndedListener(null);
    void controller.stopAll();
  });

  provide(StudioOverlayPlaybackKey, playback);
  return playback;
}

export function useStudioOverlayPlayback(): StudioOverlayPlayback {
  return (
    inject(StudioOverlayPlaybackKey, null) ?? {
      instances: ref([]),
      queuedCount: ref(0),
      error: ref(null),
      bridgeIssue: ref(null),
      sceneId: () => null,
      play: async () => undefined,
      playUrl: async () => undefined,
      stop: async () => undefined,
      stopAll: async () => undefined,
    }
  );
}
