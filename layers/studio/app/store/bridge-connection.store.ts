import { defineStore } from 'pinia';
import { computed, shallowRef } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import { type BridgeAssetUploadState, createBridgeAssetUploadState } from '../application/bridge-asset-upload';
import { bridgeAudioDevices } from '../application/bridge-audio';
import { bridgePlaysPages } from '../application/bridge-browser-source';
import {
  type BridgeConnectionState,
  createBridgeConnectionState,
  isBridgeSessionUsable,
} from '../application/bridge-connection';
import type { ScreenPickProblem } from '../application/bridge-portal';
import type {
  AudioLevels,
  DirectorMode,
  DirectorStatePayload,
  HotkeyBinding,
  MediaAction,
  OverlayVoiceEnded,
  ScreenPickedPayload,
  ScreenPickTarget,
} from '../models/bridge/contract.generated';
import { bridgeDrawnEffects } from '../models/effects';
import type { BridgeClient, BridgeCommandError, BridgeCommandPayload, BridgeCommandType } from '../ports/bridge-client';
import { portErr, type PortResult } from '../ports/result';

/** The last pick in the system dialog from this tab, for the screen layer that asked. */
export type SystemScreenPick = { elementId: string; state: 'waiting' | ScreenPickProblem };

/**
 * Connection to the local Bridge process.
 *
 * Session state, kept apart from the project document (ADR-010). Nothing here is persisted
 * or written to `ProjectFile`. Losing Bridge does not touch `studio-session.store`.
 */
export const useBridgeConnectionStore = defineStore(STORE_KEYS.BRIDGE_CONNECTION, () => {
  const state = shallowRef<BridgeConnectionState>(createBridgeConnectionState());
  let client: BridgeClient | null = null;
  let unsubscribe: (() => void) | null = null;
  let unsubscribeLevels: (() => void) | null = null;
  /** Listeners of `audio.levels`. They stay when the client changes. */
  const levelListeners = new Set<(levels: AudioLevels) => void>();
  let unsubscribeVoiceEnded: (() => void) | null = null;
  /** Listeners of `overlay.voice.ended`. They stay when the client changes. */
  const voiceEndedListeners = new Set<(ended: OverlayVoiceEnded) => void>();
  let unsubscribeDirector: (() => void) | null = null;
  /** Last `director.state` (contract 1.15). `null` while not connected or before the first one. Session state, never in the document. */
  const director = shallowRef<DirectorStatePayload | null>(null);

  const status = computed(() => state.value.status);
  const isOnline = computed(() => state.value.status === 'connected');
  const isSessionUsable = computed(() => isBridgeSessionUsable(state.value));
  const isIncompatible = computed(() => state.value.status === 'incompatible');

  const hello = computed(() =>
    state.value.status === 'connected' || state.value.status === 'handshaking' ? state.value.hello : null,
  );

  const bridgeVersion = computed(() => {
    const current = state.value;
    if (current.status === 'incompatible') {
      return current.bridgeVersion;
    }
    if (current.status === 'connecting') {
      return current.health.bridgeVersion;
    }
    return hello.value?.bridgeVersion ?? null;
  });

  const connected = computed(() => (state.value.status === 'connected' ? state.value : null));
  /** Effect types Program Output draws, `null` while no Bridge is connected. */
  const drawnEffects = computed(() =>
    connected.value ? bridgeDrawnEffects(connected.value.hello.capabilities) : null,
  );
  /** Bridge downloads director packages (`director_modules`, contract 1.16). */
  const hasDirectorModules = computed(
    () => connected.value?.hello.capabilities.features.includes('director_modules') ?? false,
  );
  /** The packages and where each is, `null` before the first `director.modules.state`. */
  const directorModules = computed(() => connected.value?.modules ?? null);
  /** Bridge switches Program on a key pressed in any program (`global_hotkeys`, contract 1.19). */
  const hasGlobalHotkeys = computed(
    () => connected.value?.hello.capabilities.features.includes('global_hotkeys') ?? false,
  );
  /** The global hotkeys Bridge keeps, `null` before the first `hotkeys.state`. */
  const hotkeys = computed(() => connected.value?.hotkeys ?? null);
  /** Bridge runs director plugins (`director_plugins`, contract 1.27). */
  const hasDirectorPlugins = computed(
    () => connected.value?.hello.capabilities.features.includes('director_plugins') ?? false,
  );
  /** The plugins Bridge found, `null` before the first `director.plugins.state`. */
  const directorPlugins = computed(() => connected.value?.plugins ?? null);
  /** Bridge runs the automatic director (`director`, contract 1.15). */
  const hasDirector = computed(() => connected.value?.hello.capabilities.features.includes('director') ?? false);
  const sessionState = computed(() => connected.value?.session?.state ?? null);
  const rtmpState = computed(() => connected.value?.rtmp?.state ?? null);
  const devices = computed(() => connected.value?.devices ?? []);
  /** Scene on Program, as Bridge reports it. */
  const programSceneId = computed(() => connected.value?.session?.programSceneId ?? null);
  /** Bridge can publish: an encoder, or `--simulate-output` (`simulated_output`). */
  const canPublish = computed(() => {
    const capabilities = connected.value?.hello.capabilities;
    return Boolean(
      capabilities && (capabilities.encoders.length > 0 || capabilities.features.includes('simulated_output')),
    );
  });
  /** Open `source.error` reports by source id. */
  const sourceErrors = computed(() => connected.value?.sourceErrors ?? {});
  /** Bridge serves the Program monitor (`GET /program.mjpeg`). */
  const canPreviewProgram = computed(
    () => connected.value?.hello.capabilities.features.includes('program_preview') ?? false,
  );
  /** Bridge draws a scene beside Program (`GET /preview.mjpeg`, `scene_preview`, contract 1.20). */
  const canPreviewScene = computed(
    () => connected.value?.hello.capabilities.features.includes('scene_preview') ?? false,
  );
  /** Bridge serves what a source shows (`GET /sources/{id}.mjpeg`, contract 1.5). */
  const canPreviewSources = computed(
    () => connected.value?.hello.capabilities.features.includes('source_preview') ?? false,
  );
  /** Bridge captures displays itself (`screen_capture`). */
  const canCaptureScreens = computed(
    () => connected.value?.hello.capabilities.features.includes('screen_capture') ?? false,
  );
  /** Bridge captures single windows itself and lists them on `windows.list` (`window_capture`). */
  const canCaptureWindows = computed(
    () => connected.value?.hello.capabilities.features.includes('window_capture') ?? false,
  );
  /** Screens and windows are picked in the system dialog (`screen_pick`, contract 1.22, Linux). */
  const canPickScreen = computed(() => connected.value?.hello.capabilities.features.includes('screen_pick') ?? false);
  /** Written by `useSystemScreenPick`. It outlives the inspector: the dialog can stay open for minutes. */
  const systemPick = shallowRef<SystemScreenPick | null>(null);

  function setSystemPick(next: SystemScreenPick | null) {
    systemPick.value = next;
  }

  /** Opens the system dialog of Bridge. Resolves when the operator has answered it. */
  function pickScreen(target: ScreenPickTarget): Promise<PortResult<ScreenPickedPayload, BridgeCommandError>> {
    return client ? client.pickScreen(target) : Promise.resolve(portErr({ kind: 'not-connected' }));
  }

  /** Last window list Bridge sent, `null` until `requestWindows` was answered. */
  const windows = computed(() => connected.value?.windows ?? null);
  /** Bridge captures cameras itself (`camera_capture`). */
  const canCaptureCameras = computed(
    () => connected.value?.hello.capabilities.features.includes('camera_capture') ?? false,
  );
  /** Bridge's microphones while the session is usable, in Bridge's order. */
  const bridgeAudioInputs = computed(() =>
    isSessionUsable.value ? bridgeAudioDevices(devices.value, 'audio_input') : [],
  );
  /** Bridge's audio outputs while the session is usable, in Bridge's order. */
  const bridgeAudioOutputs = computed(() =>
    isSessionUsable.value ? bridgeAudioDevices(devices.value, 'audio_output') : [],
  );
  /** Microphones are picked from Bridge's list. A Bridge without an audio list leaves the browser's. */
  const listsAudioInputs = computed(() => bridgeAudioInputs.value.length > 0);
  /** The monitor output is picked from Bridge's list. */
  const listsAudioOutputs = computed(() => bridgeAudioOutputs.value.length > 0);
  /**
   * Bridge mixes the program and has a project: the session is ready, running or stopping, and
   * Bridge advertises `audio_mix`. Stopping counts, so the meters do not jump to the browser and
   * back while a stream ends.
   */
  const mixesAudio = computed(() => {
    const current = connected.value;
    const session = current?.session?.state;
    return Boolean(
      current &&
      current.hello.capabilities.features.includes('audio_mix') &&
      (session === 'ready' || session === 'running' || session === 'stopping'),
    );
  });
  /** Bridge plays overlay sounds itself (`overlay_sounds`). */
  const playsOverlaySounds = computed(
    () => connected.value?.hello.capabilities.features.includes('overlay_sounds') ?? false,
  );
  /** Bridge mixes the sound of MP4 and WebM layers into Program (`visual_audio`, contract 1.11). */
  const playsVisualAudio = computed(
    () => connected.value?.hello.capabilities.features.includes('visual_audio') ?? false,
  );
  /** Bridge draws web pages on Program (`browser_source`). */
  const drawsBrowserSources = computed(
    () => connected.value?.hello.capabilities.features.includes('browser_source') ?? false,
  );
  /** Bridge mixes the sound of web pages into Program (`browser_audio`, contract 1.25). */
  const playsBrowserAudio = computed(() =>
    connected.value ? bridgePlaysPages(connected.value.hello, connected.value.modules) : false,
  );
  /** Bridge plays the headphone monitor itself (`audio_monitor`, contract 1.7). */
  const playsMonitor = computed(() => connected.value?.hello.capabilities.features.includes('audio_monitor') ?? false);
  /** Bridge captures system audio itself (`system_audio`). */
  const playsSystemAudio = computed(
    () => connected.value?.hello.capabilities.features.includes('system_audio') ?? false,
  );
  /** Bridge fades between scenes on Program (`scene_transitions`, contract 1.8). */
  const playsTransitions = computed(
    () => connected.value?.hello.capabilities.features.includes('scene_transitions') ?? false,
  );
  /** Bridge records Program to a file in its own folder (`recording`, contract 1.9). */
  const canRecord = computed(() => connected.value?.hello.capabilities.features.includes('recording') ?? false);
  /** Bridge opens its recording folder on this machine (`recording_open_folder`, contract 1.13). */
  const canOpenRecordingFolder = computed(() => {
    const features = connected.value?.hello.capabilities.features ?? [];
    return features.includes('recording') && features.includes('recording_open_folder');
  });
  /** Last `recording.state` Bridge sent, `null` before the first or without the feature. */
  const recording = computed(() => connected.value?.recording ?? null);
  /** Bridge measures the renderer and the encoders for the setup wizard (`benchmark`, contract 1.10). */
  const canBenchmark = computed(() => connected.value?.hello.capabilities.features.includes('benchmark') ?? false);
  /**
   * Last `benchmark.state` Bridge sent, `null` before the first or without the feature. Bridge
   * repeats the newest one to every new socket, so a result from an earlier run can come first.
   */
  const benchmark = computed(() => connected.value?.benchmark ?? null);
  /** Last `monitor.state` Bridge sent, `null` before the first. */
  const monitor = computed(() => connected.value?.monitor ?? null);
  /** The project Bridge has loaded, which may be another tab's. */
  const loadedProjectId = computed(() => connected.value?.session?.projectId ?? null);
  /** Bridge pauses, stops and restarts films on Program (`media_control`, contract 1.12). */
  const controlsMedia = computed(() => connected.value?.hello.capabilities.features.includes('media_control') ?? false);
  /** Bridge moves one value of the mixer at once, without a new document (`mixer_control`, contract 1.21). */
  const controlsMixer = computed(() => connected.value?.hello.capabilities.features.includes('mixer_control') ?? false);
  /** Bridge gives one picture of a source on request (`source_still`, contract 1.21). */
  const givesSourceStills = computed(
    () => connected.value?.hello.capabilities.features.includes('source_still') ?? false,
  );
  /** The films Bridge holds (paused, stopped, ended), `null` before its first `media.state`. */
  const mediaFilms = computed(() => connected.value?.media ?? null);
  /** Why the last `media.control` did not take effect on Bridge. Session state, cleared by the next success. */
  const mediaRefusal = shallowRef<'refused' | 'timeout' | null>(null);

  /** Tells Bridge to play, pause, stop or restart a film. The state comes back as `media.state`. */
  async function controlMedia(sourceId: string, action: MediaAction): Promise<boolean> {
    const result = await send('media.control', { sourceId, action });
    if (result.ok) {
      mediaRefusal.value = null;
      return true;
    }
    mediaRefusal.value = result.error.kind === 'rejected' ? 'refused' : 'timeout';
    return false;
  }

  /** Bridge accepts asset files over HTTP (contract 1.4). */
  const canUploadAssets = computed(
    () => connected.value?.hello.capabilities.features.includes('asset_upload') ?? false,
  );
  /** Asset files on their way to Bridge. Written by `useBridgeAssetUpload`. */
  const assetUpload = shallowRef<BridgeAssetUploadState>(createBridgeAssetUploadState());

  function setAssetUpload(next: BridgeAssetUploadState) {
    assetUpload.value = next;
  }

  /** The stream is simulated: nothing leaves the machine. */
  const isSimulated = computed(
    () => connected.value?.hello.capabilities.features.includes('simulated_output') ?? false,
  );

  /** Bridge lists cameras and microphones played from a recording (`--simulate-studio`, `simulated_studio`). */
  const isSimulatedStudio = computed(
    () => connected.value?.hello.capabilities.features.includes('simulated_studio') ?? false,
  );

  /** Starts the connection through `next`. A second call with the same client does nothing. */
  function connect(next: BridgeClient) {
    if (client === next) {
      return;
    }
    disconnect();
    client = next;
    state.value = next.getState();
    unsubscribe = next.subscribe((value) => {
      state.value = value;
      if (value.status !== 'connected') {
        director.value = null;
      }
    });
    unsubscribeLevels = next.subscribeAudioLevels((levels) => {
      for (const listener of levelListeners) {
        listener(levels);
      }
    });
    unsubscribeVoiceEnded = next.subscribeVoiceEnded((ended) => {
      for (const listener of voiceEndedListeners) {
        listener(ended);
      }
    });
    unsubscribeDirector = next.subscribeDirectorState((payload) => {
      director.value = payload;
    });
    next.start();
  }

  /** Asks Bridge for a mode. The new mode comes back as `director.state`, never from the `ack`. */
  function setDirectorMode(mode: DirectorMode): Promise<PortResult<void, BridgeCommandError>> {
    return send('director.setMode', { mode });
  }

  /** Asks Bridge to pause the director. The pause comes back as `director.state`, never from the `ack`. */
  function pauseDirector(): Promise<PortResult<void, BridgeCommandError>> {
    return send('director.pause', {});
  }

  /** Chooses the scene `/preview.mjpeg` draws, `null` for none. */
  function setPreviewScene(sceneId: string | null): Promise<PortResult<void, BridgeCommandError>> {
    return send('preview.setScene', { sceneId });
  }

  /** Replaces the global hotkeys in Bridge. The list comes back as `hotkeys.state`, never from the `ack`. */
  function setHotkeys(enabled: boolean, bindings: HotkeyBinding[]): Promise<PortResult<void, BridgeCommandError>> {
    return send('hotkeys.set', { enabled, bindings });
  }

  /** Reads the directors folder again. The result comes back as `director.plugins.state`. */
  function rescanDirectorPlugins(): Promise<PortResult<void, BridgeCommandError>> {
    return send('director.plugins.rescan', {});
  }

  /** Starts the plugin of the loaded document again. */
  function restartDirectorPlugin(): Promise<PortResult<void, BridgeCommandError>> {
    return send('director.plugins.restart', {});
  }

  function openDirectorFolder(): Promise<PortResult<void, BridgeCommandError>> {
    return send('director.plugins.openFolder', {});
  }

  /** Cancels the announced cut `id`. The board changes with the next `director.state`, never from the `ack`. */
  function cancelDirectorNext(id: string): Promise<PortResult<void, BridgeCommandError>> {
    return send('director.cancelNext', { id });
  }

  /** Asks Bridge to download a package. The state comes back as `director.modules.state`, never from the `ack`. */
  function installDirectorModule(id: string): Promise<PortResult<void, BridgeCommandError>> {
    return send('director.modules.install', { id });
  }

  /** Chooses the version of a package that has `versions` (contract 1.24). `null`: automatic updates. */
  function chooseDirectorModule(id: string, version: string | null): Promise<PortResult<void, BridgeCommandError>> {
    return send('director.modules.choose', { id, version });
  }

  /** Calls `listener` for every `overlay.voice.ended`, across reconnects. Returns the way to stop. */
  function onVoiceEnded(listener: (ended: OverlayVoiceEnded) => void): () => void {
    voiceEndedListeners.add(listener);
    return () => {
      voiceEndedListeners.delete(listener);
    };
  }

  /** Calls `listener` for every `audio.levels`, across reconnects. Returns the way to stop. */
  function onAudioLevels(listener: (levels: AudioLevels) => void): () => void {
    levelListeners.add(listener);
    return () => {
      levelListeners.delete(listener);
    };
  }

  /** Sends a command through the connected client. Without one the answer is `not-connected`. */
  function send<T extends BridgeCommandType>(
    type: T,
    payload: BridgeCommandPayload<T>,
  ): Promise<PortResult<void, BridgeCommandError>> {
    return client ? client.send(type, payload) : Promise.resolve(portErr({ kind: 'not-connected' }));
  }

  /** Asks Bridge for the windows it can capture. The answer arrives as `windows`. */
  function requestWindows(): Promise<PortResult<void, BridgeCommandError>> {
    return send('windows.list', {});
  }

  /** Starts a measurement. `ack` means accepted: progress and the result arrive as `benchmark.state`. */
  function startBenchmark(): Promise<PortResult<void, BridgeCommandError>> {
    return send('benchmark.start', {});
  }

  /** Stops a measurement. Resolves once the encoder process is gone, in either order with the event. */
  function cancelBenchmark(): Promise<PortResult<void, BridgeCommandError>> {
    return send('benchmark.cancel', {});
  }

  function disconnect() {
    if (!client) {
      return;
    }
    client.stop();
    unsubscribe?.();
    unsubscribe = null;
    unsubscribeLevels?.();
    unsubscribeLevels = null;
    unsubscribeVoiceEnded?.();
    unsubscribeVoiceEnded = null;
    unsubscribeDirector?.();
    unsubscribeDirector = null;
    director.value = null;
    client = null;
    state.value = createBridgeConnectionState();
  }

  return {
    state,
    status,
    isOnline,
    isSessionUsable,
    isIncompatible,
    hello,
    bridgeVersion,
    sessionState,
    rtmpState,
    devices,
    programSceneId,
    canPublish,
    isSimulated,
    isSimulatedStudio,
    sourceErrors,
    drawnEffects,
    canPreviewProgram,
    canPreviewSources,
    canPreviewScene,
    setPreviewScene,
    canCaptureScreens,
    canCaptureWindows,
    canPickScreen,
    systemPick,
    setSystemPick,
    pickScreen,
    windows,
    canCaptureCameras,
    bridgeAudioInputs,
    bridgeAudioOutputs,
    listsAudioInputs,
    listsAudioOutputs,
    canUploadAssets,
    mixesAudio,
    playsOverlaySounds,
    playsVisualAudio,
    drawsBrowserSources,
    playsBrowserAudio,
    playsTransitions,
    playsMonitor,
    playsSystemAudio,
    canRecord,
    canOpenRecordingFolder,
    recording,
    canBenchmark,
    benchmark,
    monitor,
    loadedProjectId,
    director,
    hasDirector,
    hasDirectorModules,
    directorModules,
    hasDirectorPlugins,
    directorPlugins,
    rescanDirectorPlugins,
    restartDirectorPlugin,
    openDirectorFolder,
    cancelDirectorNext,
    installDirectorModule,
    chooseDirectorModule,
    hasGlobalHotkeys,
    hotkeys,
    setHotkeys,
    setDirectorMode,
    pauseDirector,
    controlsMedia,
    controlsMixer,
    givesSourceStills,
    mediaFilms,
    mediaRefusal,
    controlMedia,
    onAudioLevels,
    onVoiceEnded,
    assetUpload,
    setAssetUpload,
    connect,
    disconnect,
    send,
    requestWindows,
    startBenchmark,
    cancelBenchmark,
  };
});
