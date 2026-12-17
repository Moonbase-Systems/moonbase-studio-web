import type { InjectionKey, Ref } from 'vue';
import { computed, inject, onMounted, onScopeDispose, provide, reactive, shallowRef, watch } from 'vue';

import {
  assignLevels,
  type AudioLevels,
  type BridgeMeters,
  emptyAudioLevels,
  LEVELS_STALE_MS,
  restingBridgeMeters,
  routeMeters,
  stepBridgeMeters,
} from '../application/audio-meters';
import { channelMonitorsInBrowser, initialMonitorSplit, type MonitorSplit } from '../application/bridge-monitor';
import {
  type BridgeFilmReading,
  emptyFilmProof,
  filmChannelsOnBridge,
  type FilmProof,
  stepFilmProof,
} from '../application/film-sound-proof';
import { handFilmChannels } from '../application/film-steering';
import {
  AudioEngine,
  type AudioGraphSnapshot,
  type MonitorSinkResult,
  type OverlayInstanceStart,
} from '../infrastructure/audio/audio-engine';
import { type AudioEffect, channelAudibleInScene, enabledChannelIdsInScene } from '../models/audio.domain';
import { createDefaultOverlayBus } from '../models/overlay-sound.domain';
import { isVisualSoundSource } from '../models/source.domain';
import { filmTransport } from '../playback/film-transport';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { useBridgeMonitor } from './useBridgeMonitor';

export type StudioAudioEngineHandle = {
  levels: AudioLevels;
  /** Who plays the headphone monitor, and what Bridge takes over from the browser. */
  monitorSplit: Readonly<Ref<MonitorSplit>>;
  /** The film channels whose sound Bridge delivers now (`film-sound-proof.ts`). */
  filmChannelsOnBridge: Readonly<Ref<ReadonlySet<string>>>;
  armStream: (sourceId: string, stream: MediaStream, release?: () => void) => void;
  armFile: (sourceId: string, url: string) => Promise<void>;
  /** The `<video>` drawing a layer's file, or null when no layer shows it any more. */
  setVideoElement: (sourceId: string, element: HTMLVideoElement | null) => void;
  hasArmed: (sourceId: string) => boolean;
  getProgramStream: () => MediaStream | null;
  readProgramFrequency: (bins: Uint8Array) => boolean;
  readCurve: (effect: AudioEffect) => { frequencies: number[]; magnitudeDb: number[] } | null;
  setMonitorSink: (sinkId: string) => Promise<MonitorSinkResult>;
  loadOverlayBuffer: (cacheKey: string, url: string) => Promise<AudioBuffer>;
  retainOverlayBuffers: (keep: ReadonlySet<string>) => void;
  startOverlayInstance: (request: OverlayInstanceStart) => void;
  stopOverlayInstance: (instanceId: string) => void;
  setOverlayInstanceGain: (instanceId: string, volumeDb: number, muted: boolean) => void;
  setOverlayEndedListener: (listener: ((instanceId: string) => void) | null) => void;
};

const StudioAudioEngineKey: InjectionKey<StudioAudioEngineHandle> = Symbol('studio-audio-engine');

const snapshotFromStore = (
  project: NonNullable<ReturnType<typeof useStudioSessionStore>['project']>,
  activeSceneId: string | null,
  split: MonitorSplit,
  filmsOnBridge: ReadonlySet<string>,
): AudioGraphSnapshot => {
  const scene = project.scenes.find((item) => item.id === activeSceneId);
  const enabled = enabledChannelIdsInScene(scene, project.audioMixer.channels, project.sources);
  return {
    master: {
      volume: project.audioMixer.master.volume,
      muted: project.audioMixer.master.muted,
      effects: project.audioMixer.master.effects,
    },
    channels: project.audioMixer.channels.map((channel) => ({
      id: channel.id,
      sourceIds: [...channel.sourceIds],
      trimDb: channel.trimDb,
      faderDb: channel.faderDb,
      pan: channel.pan,
      muted: channel.muted,
      solo: channel.solo,
      monitoring: channel.monitoring,
      enabledInScene: channelAudibleInScene(channel, enabled),
      monitorInBrowser: channelMonitorsInBrowser(
        channel.sourceIds,
        project.sources,
        split,
        project.assets,
        filmsOnBridge.has(channel.id),
      ),
      effects: channel.effects,
    })),
    overlay: {
      faderDb: project.audioMixer.overlay.faderDb,
      muted: project.audioMixer.overlay.muted,
      solo: project.audioMixer.overlay.solo,
      monitoring: project.audioMixer.overlay.monitoring,
      monitorInBrowser: !(split.player === 'bridge' && split.overlaySounds),
      effects: project.audioMixer.overlay.effects,
    },
  };
};

export function provideStudioAudioEngine(): StudioAudioEngineHandle {
  const store = useStudioSessionStore();
  const bridge = useBridgeConnectionStore();
  const levels = reactive<AudioLevels>(emptyAudioLevels());
  const split = useBridgeMonitor(() => store.project?.id ?? null);
  /** What the browser graph measures. It keeps measuring: it still monitors and records. */
  let browser = emptyAudioLevels();
  /** What Bridge measures, while Bridge mixes the program of this document. */
  let meters: BridgeMeters | null = null;
  let staleTimer: ReturnType<typeof setTimeout> | null = null;
  /** Bridge's last reading of each channel, with the `live` flag of contract 1.12 when it has it. */
  let bridgeReadings: BridgeFilmReading[] = [];
  let filmProof: FilmProof = emptyFilmProof;
  /** `positionMs` of the reading that is being shown now. Plain: it changes at 15 Hz. */
  let newPositions: Map<string, number | null | undefined> | null = null;
  /** The film channels whose sound Bridge delivers: the browser keeps them out of the monitor. */
  const filmsOnBridge = shallowRef<ReadonlySet<string>>(new Set());
  const armedIds = new Set<string>();
  const videoElements = new Map<string, HTMLVideoElement>();
  let engine: AudioEngine | null = null;
  let stopWatch: (() => void) | null = null;
  let endedListener: ((instanceId: string) => void) | null = null;

  /** Bridge mixes the program, and has the project of this tab (it may be on air with another's). */
  const fromBridge = computed(
    () => bridge.mixesAudio && bridge.loadedProjectId !== null && bridge.loadedProjectId === store.project?.id,
  );

  /** The film sources of each channel that carries a film. */
  const filmChannels = (): { channelId: string; sourceIds: string[] }[] => {
    const project = store.project;
    if (!project) {
      return [];
    }
    const films = new Set(project.sources.filter(isVisualSoundSource).map((source) => source.id));
    return project.audioMixer.channels
      .map((channel) => ({ channelId: channel.id, sourceIds: channel.sourceIds.filter((id) => films.has(id)) }))
      .filter((channel) => channel.sourceIds.length > 0);
  };

  /** The channels that carry the sound of a film (an MP4 or WebM layer). */
  const filmChannelIds = (): string[] => {
    const project = store.project;
    if (!project) {
      return [];
    }
    const films = new Set(project.sources.filter(isVisualSoundSource).map((source) => source.id));
    return project.audioMixer.channels
      .filter((channel) => channel.sourceIds.some((sourceId) => films.has(sourceId)))
      .map((channel) => channel.id);
  };

  /**
   * Who plays each film now. Bridge's readings count only while Bridge mixes this document and
   * keeps sending: when it goes away or falls silent on the wire, the browser plays at once.
   */
  const refreshFilmProof = () => {
    const proving = fromBridge.value && meters !== null && !meters.stale;
    filmProof = stepFilmProof({
      previous: filmProof,
      channelIds: filmChannelIds(),
      bridge: proving ? bridgeReadings : null,
      browser: browser.channels,
      now: performance.now(),
    });
    handFilmChannels({
      films: filmChannels(),
      current: filmsOnBridge.value,
      next: filmChannelsOnBridge(filmProof),
      positions: proving ? newPositions : null,
      steer: (sourceId, positionMs) => filmTransport.steer(sourceId, positionMs),
      publish: (next) => {
        filmsOnBridge.value = next;
      },
    });
    newPositions = null;
  };

  const show = () => {
    refreshFilmProof();
    assignLevels(
      levels,
      routeMeters({
        browser,
        bridge: meters,
        overlayFromBridge: bridge.playsOverlaySounds,
        overlayEffectIds: store.project?.audioMixer.overlay.effects.map((effect) => effect.id) ?? [],
        browserFilms: new Set(filmChannelIds().filter((id) => !filmsOnBridge.value.has(id))),
      }),
    );
  };

  const clearStaleTimer = () => {
    if (staleTimer !== null) {
      clearTimeout(staleTimer);
      staleTimer = null;
    }
  };

  /** No reading for `LEVELS_STALE_MS`: the meters fall to the floor and say so. */
  const armStaleTimer = () => {
    clearStaleTimer();
    staleTimer = setTimeout(() => {
      staleTimer = null;
      meters = restingBridgeMeters(performance.now(), true);
      show();
    }, LEVELS_STALE_MS);
  };

  const stopLevels = bridge.onAudioLevels((event) => {
    if (!fromBridge.value) {
      return;
    }
    const now = performance.now();
    meters = stepBridgeMeters(meters ?? restingBridgeMeters(now), event, now);
    bridgeReadings = event.channels.map((level) => ({
      channelId: level.channelId,
      peakDb: level.peakDb,
      // Absent from a Bridge before 1.12: the level decides then (`film-sound-proof.ts`).
      live: level.live,
    }));
    newPositions = new Map(event.channels.map((level) => [level.channelId, level.positionMs]));
    armStaleTimer();
    show();
  });

  const stopFromBridgeWatch = watch(
    fromBridge,
    (active) => {
      bridgeReadings = [];
      if (active) {
        meters = restingBridgeMeters(performance.now());
        armStaleTimer();
      } else {
        clearStaleTimer();
        meters = null;
      }
      show();
    },
    { immediate: true },
  );
  const stopOverlayWatch = watch(() => bridge.playsOverlaySounds, show);

  /**
   * A video's sound is armed while the source has a channel, and its element is muted without
   * one. The element is never released with the audio sources: it is the layer's own picture.
   */
  const reconcileVideos = () => {
    const project = store.project;
    if (!engine) {
      return;
    }
    for (const [sourceId, element] of videoElements) {
      const channeled = project?.audioMixer.channels.some((channel) => channel.sourceIds.includes(sourceId)) ?? false;
      if (channeled) {
        engine.armVideo(sourceId, element);
      } else if (engine.hasArmed(sourceId)) {
        engine.releaseSource(sourceId);
      }
    }
  };

  const handle: StudioAudioEngineHandle = {
    levels,
    monitorSplit: split,
    filmChannelsOnBridge: filmsOnBridge,
    armStream: (sourceId, stream, release) => {
      engine?.armStream(sourceId, stream, release);
      armedIds.add(sourceId);
    },
    armFile: async (sourceId, url) => {
      if (!engine) {
        return;
      }
      await engine.armFile(sourceId, url);
      armedIds.add(sourceId);
    },
    setVideoElement: (sourceId, element) => {
      if (element) {
        videoElements.set(sourceId, element);
      } else {
        videoElements.delete(sourceId);
      }
      reconcileVideos();
    },
    hasArmed: (sourceId) => engine?.hasArmed(sourceId) ?? false,
    getProgramStream: () => engine?.getProgramStream() ?? null,
    readProgramFrequency: (bins) => engine?.readProgramFrequency(bins) ?? false,
    readCurve: (effect) => engine?.readCurve(effect) ?? null,
    setMonitorSink: async (sinkId) => engine?.setMonitorSink(sinkId) ?? { ok: false, reason: 'unsupported' },
    loadOverlayBuffer: async (cacheKey, url) => {
      if (!engine) {
        throw new Error('Audio engine is not running');
      }
      return engine.loadOverlayBuffer(cacheKey, url);
    },
    retainOverlayBuffers: (keep) => engine?.retainOverlayBuffers(keep),
    startOverlayInstance: (request) => engine?.startOverlayInstance(request),
    stopOverlayInstance: (instanceId) => engine?.stopOverlayInstance(instanceId),
    setOverlayInstanceGain: (instanceId, volumeDb, muted) =>
      engine?.setOverlayInstanceGain(instanceId, volumeDb, muted),
    setOverlayEndedListener: (listener) => {
      endedListener = listener;
      engine?.setOverlayEndedListener(listener);
    },
  };

  onMounted(() => {
    const next = new AudioEngine();
    engine = next;
    next.setOverlayEndedListener(endedListener);
    next.setLevelListener((reading) => {
      browser = reading;
      show();
    });

    stopWatch = watch(
      () => {
        const project = store.project;
        if (!project) {
          return null;
        }
        return {
          snapshot: snapshotFromStore(project, store.activeSceneId, split.value, filmsOnBridge.value),
          sourceIds: project.sources.filter((source) => source.type === 'audio').map((source) => source.id),
        };
      },
      (current) => {
        if (!engine) {
          return;
        }
        if (!current) {
          const idle = createDefaultOverlayBus();
          engine.sync({
            master: { volume: 1, muted: true, effects: [] },
            channels: [],
            overlay: {
              faderDb: idle.faderDb,
              muted: true,
              solo: idle.solo,
              monitoring: idle.monitoring,
              monitorInBrowser: true,
              effects: [],
            },
          });
          return;
        }
        engine.sync(current.snapshot);
        reconcileVideos();
        const keep = new Set(current.sourceIds);
        for (const sourceId of [...armedIds]) {
          if (!keep.has(sourceId)) {
            engine.releaseSource(sourceId);
            armedIds.delete(sourceId);
          }
        }
      },
      { deep: true, immediate: true },
    );
  });

  onScopeDispose(() => {
    stopLevels();
    stopFromBridgeWatch();
    stopOverlayWatch();
    clearStaleTimer();
    stopWatch?.();
    engine?.dispose();
    engine = null;
    armedIds.clear();
  });

  provide(StudioAudioEngineKey, handle);
  return handle;
}

export function useStudioAudioEngine(): StudioAudioEngineHandle {
  return (
    inject(StudioAudioEngineKey, null) ?? {
      levels: reactive(emptyAudioLevels()),
      monitorSplit: shallowRef(initialMonitorSplit),
      filmChannelsOnBridge: shallowRef<ReadonlySet<string>>(new Set()),
      armStream: () => undefined,
      armFile: async () => undefined,
      setVideoElement: () => undefined,
      hasArmed: () => false,
      getProgramStream: () => null,
      readProgramFrequency: () => false,
      readCurve: () => null,
      setMonitorSink: async () => ({ ok: false, reason: 'unsupported' }),
      loadOverlayBuffer: async () => {
        throw new Error('Audio engine is not running');
      },
      retainOverlayBuffers: () => undefined,
      startOverlayInstance: () => undefined,
      stopOverlayInstance: () => undefined,
      setOverlayInstanceGain: () => undefined,
      setOverlayEndedListener: () => undefined,
    }
  );
}
