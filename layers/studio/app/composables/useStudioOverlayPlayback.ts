import type { InjectionKey, Ref } from 'vue';
import { computed, inject, onScopeDispose, provide, ref, watch } from 'vue';

import { bridgeCanPlayAsset } from '../application/bridge-asset-upload';
import { type BridgeOverlayIssue, createBridgeOverlayPort, sceneChangeFrom } from '../application/bridge-overlay-port';
import type { OverlayRuntimeInstance } from '../application/overlay-playback';
import { OverlayPlaybackController, type OverlayPlaybackError } from '../application/overlay-playback-session';
import { peekOverlayAssetUrl } from '../infrastructure/audio/overlay-asset-url';
import type { Project } from '../models/project.domain';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import type { StudioAudioEngineHandle } from './useStudioAudioEngine';

export type StudioOverlayPlayback = {
  instances: Ref<readonly OverlayRuntimeInstance[]>;
  error: Ref<OverlayPlaybackError | null>;
  /** Why a sound does not play on Program, while Bridge plays them. Clears itself after a while. */
  bridgeIssue: Ref<BridgeOverlayIssue | null>;
  play: (soundId: string) => Promise<void>;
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
    createId: () => crypto.randomUUID(),
    resolve: (assetId) => resolveAsset(store.project, assetId),
    onChange: () => {
      instances.value = [...controller.instances];
    },
    onError: (code) => {
      error.value = code;
    },
  });
  /** The one place an end reaches the controller, whichever voice reported it. */
  function finishInstance(instanceId: string) {
    if (finishing.has(instanceId)) {
      return;
    }
    finishing.add(instanceId);
    void controller.onEnded(instanceId).finally(() => {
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
    error,
    bridgeIssue,
    play: async (soundId) => {
      const sound = store.project?.audioMixer.overlay.sounds.find((item) => item.id === soundId);
      if (!sound) {
        return;
      }
      const outcome = await controller.play(sound);
      error.value = outcome === 'missing-bytes' || outcome === 'decode-failed' ? outcome : null;
    },
    stop: (instanceId) => controller.stop(instanceId),
    stopAll: () => controller.stopAll(),
  };

  watch(
    () => ({ active: active.value, sceneId: playbackSceneId() }),
    (next, previous) => {
      if (!sceneChangeFrom(previous, next)) {
        return;
      }
      const policy = store.project?.audioMixer.overlay.sceneChangePolicy ?? 'continue';
      void controller.applySceneChange(policy);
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
      error: ref(null),
      bridgeIssue: ref(null),
      play: async () => undefined,
      stop: async () => undefined,
      stopAll: async () => undefined,
    }
  );
}
