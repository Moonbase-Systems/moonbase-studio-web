import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { BridgeConnectionState } from '../application/bridge-connection';
import type {
  AudioLevels,
  BenchmarkStatePayload,
  DirectorStatePayload,
  OverlayVoiceEnded,
} from '../models/bridge/contract.generated';
import {
  audioLevels,
  bridgeHello,
  devicesChanged,
  directorPluginsState,
  directorState,
  hotkeysState,
  monitorState,
  overlayVoiceEnded,
  recordingState,
  rtmpState,
  screenPicked,
  sessionState,
} from '../models/bridge/examples.generated';
import type { BridgeClient } from '../ports/bridge-client';
import { portErr, portOk } from '../ports/result';
import { useBridgeConnectionStore } from './bridge-connection.store';
import { useStudioSessionStore } from './studio-session.store';

const fakeClient = () => {
  let state: BridgeConnectionState = { status: 'stopped' };
  const listeners = new Set<(next: BridgeConnectionState) => void>();
  const levelListeners = new Set<(levels: AudioLevels) => void>();
  const endedListeners = new Set<(ended: OverlayVoiceEnded) => void>();
  const directorListeners = new Set<(director: DirectorStatePayload) => void>();
  const client: BridgeClient = {
    start: vi.fn(() => emit({ status: 'offline', attempt: 0 })),
    stop: vi.fn(() => emit({ status: 'stopped' })),
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    subscribeAudioLevels: (listener) => {
      levelListeners.add(listener);
      return () => levelListeners.delete(listener);
    },
    subscribeVoiceEnded: (listener) => {
      endedListeners.add(listener);
      return () => endedListeners.delete(listener);
    },
    subscribeDirectorState: (listener) => {
      directorListeners.add(listener);
      return () => directorListeners.delete(listener);
    },
    send: vi.fn(() => Promise.resolve(portOk(undefined))),
    pickScreen: vi.fn(() => Promise.resolve(portOk(screenPicked.payload))),
  };
  function emit(next: BridgeConnectionState) {
    state = next;
    for (const listener of listeners) {
      listener(next);
    }
  }
  const levels = (value: AudioLevels) => {
    for (const listener of levelListeners) {
      listener(value);
    }
  };
  const voiceEnded = (value: OverlayVoiceEnded) => {
    for (const listener of endedListeners) {
      listener(value);
    }
  };
  const emitDirector = (value: DirectorStatePayload) => {
    for (const listener of directorListeners) {
      listener(value);
    }
  };
  return {
    client,
    emit,
    listeners,
    levelListeners,
    levels,
    endedListeners,
    voiceEnded,
    directorListeners,
    directorState: emitDirector,
  };
};

describe('useBridgeConnectionStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('follows the client from offline to connected', () => {
    const store = useBridgeConnectionStore();
    const { client, emit } = fakeClient();

    store.connect(client);
    expect(client.start).toHaveBeenCalledOnce();
    expect(store.status).toBe('offline');
    expect(store.isOnline).toBe(false);
    expect(store.isSessionUsable).toBe(false);

    emit({
      status: 'connected',
      hello: bridgeHello.payload,
      session: sessionState.payload,
      rtmp: rtmpState.payload,
      devices: devicesChanged.payload.devices,
      stats: [],
      sourceErrors: {},
      monitor: null,
      recording: null,
      benchmark: null,
      media: null,
      modules: null,
      plugins: null,
      hotkeys: null,
      windows: null,
    });
    expect(store.isOnline).toBe(true);
    expect(store.isSessionUsable).toBe(true);
    expect(store.bridgeVersion).toBe('0.1.0');
    expect(store.sessionState).toBe('ready');
    expect(store.canPreviewProgram).toBe(true);
    expect(store.rtmpState).toBe(rtmpState.payload.state);
    expect(store.devices).toEqual(devicesChanged.payload.devices);
  });

  it('picks in the system dialog only through a client, and knows the feature', async () => {
    const store = useBridgeConnectionStore();
    await expect(store.pickScreen('display')).resolves.toEqual(portErr({ kind: 'not-connected' }));
    expect(store.canPickScreen).toBe(false);

    const { client, emit } = fakeClient();
    store.connect(client);
    await expect(store.pickScreen('window')).resolves.toEqual(portOk(screenPicked.payload));
    expect(client.pickScreen).toHaveBeenCalledWith('window');
    emit({
      status: 'connected',
      hello: {
        ...bridgeHello.payload,
        capabilities: { ...bridgeHello.payload.capabilities, features: ['screen_pick'] },
      },
      session: sessionState.payload,
      rtmp: null,
      devices: [],
      stats: [],
      sourceErrors: {},
      monitor: null,
      recording: null,
      benchmark: null,
      media: null,
      modules: null,
      plugins: null,
      hotkeys: null,
      windows: null,
    });
    expect(store.canPickScreen).toBe(true);
  });

  describe('director', () => {
    const connectedState = (features: string[]): BridgeConnectionState => ({
      status: 'connected',
      hello: { ...bridgeHello.payload, capabilities: { ...bridgeHello.payload.capabilities, features } },
      session: sessionState.payload,
      rtmp: null,
      devices: [],
      stats: [],
      sourceErrors: {},
      monitor: null,
      recording: null,
      benchmark: null,
      media: null,
      modules: null,
      plugins: null,
      hotkeys: null,
      windows: null,
    });

    it('keeps the last director.state and forgets it when the connection goes', () => {
      const store = useBridgeConnectionStore();
      const fake = fakeClient();
      store.connect(fake.client);
      expect(store.director).toBeNull();

      fake.emit(connectedState(['director']));
      fake.directorState(directorState.payload);
      expect(store.director).toEqual(directorState.payload);

      fake.emit({ status: 'offline', attempt: 1 });
      expect(store.director).toBeNull();

      fake.emit(connectedState(['director']));
      fake.directorState(directorState.payload);
      store.disconnect();
      expect(store.director).toBeNull();
      expect(fake.directorListeners.size).toBe(0);
    });

    it('has a director only with its flag', () => {
      const store = useBridgeConnectionStore();
      const fake = fakeClient();
      store.connect(fake.client);
      fake.emit(connectedState([]));
      expect(store.hasDirector).toBe(false);
      fake.emit(connectedState(['director']));
      expect(store.hasDirector).toBe(true);
    });

    it('asks for a mode with director.setMode', async () => {
      const store = useBridgeConnectionStore();
      const fake = fakeClient();
      store.connect(fake.client);
      await store.setDirectorMode('auto');
      expect(fake.client.send).toHaveBeenCalledWith('director.setMode', { mode: 'auto' });
    });

    it('asks for a pause with director.pause', async () => {
      const store = useBridgeConnectionStore();
      const fake = fakeClient();
      store.connect(fake.client);
      await store.pauseDirector();
      expect(fake.client.send).toHaveBeenCalledWith('director.pause', {});
    });
  });

  it('knows whether Bridge records and what the recording does', () => {
    const store = useBridgeConnectionStore();
    const { client, emit } = fakeClient();
    store.connect(client);
    const base = {
      status: 'connected' as const,
      hello: bridgeHello.payload,
      session: sessionState.payload,
      rtmp: null,
      devices: [],
      stats: [],
      sourceErrors: {},
      monitor: null,
      benchmark: null,
      media: null,
      modules: null,
      plugins: null,
      hotkeys: null,
      windows: null,
    };
    emit({
      ...base,
      hello: { ...bridgeHello.payload, capabilities: { ...bridgeHello.payload.capabilities, features: [] } },
      recording: null,
    });
    expect(store.canRecord).toBe(false);
    expect(store.recording).toBeNull();

    emit({
      ...base,
      hello: {
        ...bridgeHello.payload,
        capabilities: { ...bridgeHello.payload.capabilities, features: ['recording'] },
      },
      recording: recordingState.payload,
    });
    expect(store.canRecord).toBe(true);
    expect(store.recording?.file).toBe('Wywiad-20261216-143012.mkv');
  });

  it('opens the recording folder only with its own flag next to recording', () => {
    const store = useBridgeConnectionStore();
    const { client, emit } = fakeClient();
    store.connect(client);
    const base = {
      status: 'connected' as const,
      session: null,
      rtmp: null,
      devices: [],
      stats: [],
      sourceErrors: {},
      monitor: null,
      recording: null,
      benchmark: null,
      media: null,
      modules: null,
      plugins: null,
      hotkeys: null,
      windows: null,
    };
    const features = (list: string[]) => ({
      ...base,
      hello: { ...bridgeHello.payload, capabilities: { ...bridgeHello.payload.capabilities, features: list } },
    });
    emit(features(['recording']));
    expect(store.canOpenRecordingFolder).toBe(false);
    emit(features(['recording', 'recording_open_folder']));
    expect(store.canOpenRecordingFolder).toBe(true);
    emit(features(['recording_open_folder']));
    expect(store.canOpenRecordingFolder).toBe(false);
  });

  it('reports an incompatible Bridge with its version', () => {
    const store = useBridgeConnectionStore();
    const { client, emit } = fakeClient();
    store.connect(client);
    emit({ status: 'incompatible', bridgeVersion: '2.0.0', contract: { major: 2, minor: 0 } });

    expect(store.isIncompatible).toBe(true);
    expect(store.bridgeVersion).toBe('2.0.0');
    expect(store.devices).toEqual([]);
  });

  it('stops the client and unsubscribes on disconnect', () => {
    const store = useBridgeConnectionStore();
    const { client, listeners } = fakeClient();
    store.connect(client);
    store.connect(client);
    expect(client.start).toHaveBeenCalledOnce();

    store.disconnect();
    expect(client.stop).toHaveBeenCalledOnce();
    expect(listeners.size).toBe(0);
    expect(store.status).toBe('stopped');
  });

  it('does not touch the project document', () => {
    const session = useStudioSessionStore();
    session.initialize();
    session.createProject({ name: 'Doc' });
    const before = session.project;

    const store = useBridgeConnectionStore();
    const { client, emit } = fakeClient();
    store.connect(client);
    emit({ status: 'offline', attempt: 3 });
    store.disconnect();

    expect(session.project).toBe(before);
    expect(session.isDirty).toBe(false);
  });

  it('lists no audio devices until the session is usable', () => {
    const store = useBridgeConnectionStore();
    const { client, emit } = fakeClient();
    store.connect(client);
    emit({ status: 'offline', attempt: 1 });
    expect(store.listsAudioInputs).toBe(false);
    expect(store.bridgeAudioOutputs).toEqual([]);
  });

  describe('benchmark', () => {
    const withFeatures = (features: string[], benchmark: BenchmarkStatePayload | null): BridgeConnectionState => ({
      status: 'connected',
      hello: { ...bridgeHello.payload, capabilities: { ...bridgeHello.payload.capabilities, features } },
      session: sessionState.payload,
      rtmp: null,
      devices: [],
      stats: [],
      sourceErrors: {},
      monitor: null,
      recording: null,
      benchmark,
      media: null,
      modules: null,
      plugins: null,
      hotkeys: null,
      windows: null,
    });

    it('offers the measurement only while Bridge advertises the feature', () => {
      const store = useBridgeConnectionStore();
      const { client, emit } = fakeClient();
      store.connect(client);
      emit(withFeatures([], null));
      expect(store.canBenchmark).toBe(false);
      emit(withFeatures(['benchmark'], { state: 'idle' }));
      expect(store.canBenchmark).toBe(true);
      expect(store.benchmark).toEqual({ state: 'idle' });
      emit({ status: 'offline', attempt: 1 });
      expect(store.canBenchmark).toBe(false);
      expect(store.benchmark).toBeNull();
    });

    it('sends empty start and cancel commands', async () => {
      const store = useBridgeConnectionStore();
      const { client } = fakeClient();
      const send = vi.mocked(client.send);
      store.connect(client);
      await store.startBenchmark();
      await store.cancelBenchmark();
      expect(send.mock.calls).toEqual([
        ['benchmark.start', {}],
        ['benchmark.cancel', {}],
      ]);
    });
  });

  describe('director plugins', () => {
    const connected = (features: string[]) =>
      ({
        status: 'connected',
        hello: { ...bridgeHello.payload, capabilities: { ...bridgeHello.payload.capabilities, features } },
        session: sessionState.payload,
        rtmp: null,
        devices: [],
        stats: [],
        sourceErrors: {},
        monitor: null,
        recording: null,
        benchmark: null,
        media: null,
        modules: null,
        plugins: directorPluginsState.payload,
        hotkeys: null,
        windows: null,
      }) as unknown as BridgeConnectionState;

    it('keeps the plugin list behind its feature and forgets it when the connection goes', () => {
      const store = useBridgeConnectionStore();
      const { client, emit } = fakeClient();
      store.connect(client);
      emit(connected(['director']));
      expect(store.hasDirectorPlugins).toBe(false);
      emit(connected(['director', 'director_plugins']));
      expect(store.hasDirectorPlugins).toBe(true);
      expect(store.directorPlugins).toEqual(directorPluginsState.payload);
      emit({ status: 'offline', attempt: 1 });
      expect(store.directorPlugins).toBeNull();
    });

    it('sends the four commands', async () => {
      const store = useBridgeConnectionStore();
      const { client, emit } = fakeClient();
      store.connect(client);
      emit(connected(['director_plugins']));
      const send = vi.mocked(client.send);
      await store.rescanDirectorPlugins();
      expect(send).toHaveBeenLastCalledWith('director.plugins.rescan', {});
      await store.restartDirectorPlugin();
      expect(send).toHaveBeenLastCalledWith('director.plugins.restart', {});
      await store.openDirectorFolder();
      expect(send).toHaveBeenLastCalledWith('director.plugins.openFolder', {});
      await store.cancelDirectorNext('n-17');
      expect(send).toHaveBeenLastCalledWith('director.cancelNext', { id: 'n-17' });
    });
  });

  describe('director packages', () => {
    const withModules = (features: string[], modules: unknown) =>
      ({
        status: 'connected',
        hello: { ...bridgeHello.payload, capabilities: { ...bridgeHello.payload.capabilities, features } },
        session: sessionState.payload,
        rtmp: null,
        devices: [],
        stats: [],
        sourceErrors: {},
        monitor: null,
        recording: null,
        benchmark: null,
        media: null,
        modules,
        plugins: null,
        hotkeys: null,
        windows: null,
      }) as BridgeConnectionState;

    it('reads the feature and the list, and sends the install and the choice of a version', async () => {
      const store = useBridgeConnectionStore();
      const { client, emit } = fakeClient();
      store.connect(client);
      emit(withModules([], null));
      expect(store.hasDirectorModules).toBe(false);
      expect(store.directorModules).toBeNull();
      const list = [{ id: 'browser', version: '1.0.0', state: 'missing', sizeBytes: 1, signals: [] }];
      emit(withModules(['director_modules'], list));
      expect(store.hasDirectorModules).toBe(true);
      expect(store.directorModules).toEqual(list);
      const send = vi.mocked(client.send);
      await store.installDirectorModule('browser');
      expect(send).toHaveBeenLastCalledWith('director.modules.install', { id: 'browser' });
      await store.chooseDirectorModule('browser', '158.0.7');
      expect(send).toHaveBeenLastCalledWith('director.modules.choose', { id: 'browser', version: '158.0.7' });
      await store.chooseDirectorModule('browser', null);
      expect(send).toHaveBeenLastCalledWith('director.modules.choose', { id: 'browser', version: null });
    });

    it('reads the global hotkeys feature and state, and sends the whole list', async () => {
      const store = useBridgeConnectionStore();
      const { client, emit } = fakeClient();
      store.connect(client);
      emit(withModules([], null));
      expect(store.hasGlobalHotkeys).toBe(false);
      expect(store.hotkeys).toBeNull();
      const connected = withModules(['global_hotkeys'], null);
      emit({ ...connected, hotkeys: hotkeysState.payload } as BridgeConnectionState);
      expect(store.hasGlobalHotkeys).toBe(true);
      expect(store.hotkeys).toEqual(hotkeysState.payload);
      const bindings = [{ action: 'scene.1', keys: { modifiers: [], code: 'F13' } }];
      await store.setHotkeys(true, bindings);
      expect(vi.mocked(client.send)).toHaveBeenLastCalledWith('hotkeys.set', { enabled: true, bindings });
    });
  });

  describe('media control', () => {
    const withMedia = (
      features: string[],
      media: { sourceId: string; state: 'paused' }[] | null,
    ): BridgeConnectionState => ({
      status: 'connected',
      hello: { ...bridgeHello.payload, capabilities: { ...bridgeHello.payload.capabilities, features } },
      session: sessionState.payload,
      rtmp: null,
      devices: [],
      stats: [],
      sourceErrors: {},
      monitor: null,
      recording: null,
      benchmark: null,
      media,
      modules: null,
      plugins: null,
      hotkeys: null,
      windows: null,
    });

    it('offers film control only while Bridge advertises media_control, and shows its list', () => {
      const store = useBridgeConnectionStore();
      const { client, emit } = fakeClient();
      store.connect(client);
      emit(withMedia([], null));
      expect(store.controlsMedia).toBe(false);
      expect(store.mediaFilms).toBeNull();
      emit(withMedia(['media_control'], [{ sourceId: 'film', state: 'paused' }]));
      expect(store.controlsMedia).toBe(true);
      expect(store.mediaFilms).toEqual([{ sourceId: 'film', state: 'paused' }]);
      emit({ status: 'offline', attempt: 1 });
      expect(store.controlsMedia).toBe(false);
      expect(store.mediaFilms).toBeNull();
    });

    it('sends media.control, and remembers a refusal until the next success', async () => {
      const store = useBridgeConnectionStore();
      const { client } = fakeClient();
      const send = vi.mocked(client.send);
      store.connect(client);
      expect(await store.controlMedia('film', 'restart')).toBe(true);
      expect(send).toHaveBeenLastCalledWith('media.control', { sourceId: 'film', action: 'restart' });
      send.mockResolvedValueOnce(portErr({ kind: 'rejected', code: 'invalid_state', message: 'no project' }));
      expect(await store.controlMedia('film', 'pause')).toBe(false);
      expect(store.mediaRefusal).toBe('refused');
      send.mockResolvedValueOnce(portErr({ kind: 'timeout' }));
      expect(await store.controlMedia('film', 'pause')).toBe(false);
      expect(store.mediaRefusal).toBe('timeout');
      expect(await store.controlMedia('film', 'play')).toBe(true);
      expect(store.mediaRefusal).toBeNull();
    });
  });

  describe('audio from Bridge', () => {
    const connectedWith = (features: string[], state: 'connected' | 'ready' | 'running' | 'stopping' | 'error') => ({
      status: 'connected' as const,
      hello: {
        ...bridgeHello.payload,
        capabilities: { ...bridgeHello.payload.capabilities, features },
      },
      session: { ...sessionState.payload, state },
      rtmp: rtmpState.payload,
      devices: [],
      stats: [],
      sourceErrors: {},
      monitor: null,
      recording: null,
      benchmark: null,
      media: null,
      modules: null,
      plugins: null,
      hotkeys: null,
      windows: null,
    });

    it('mixes audio while the session is ready, running or stopping and Bridge says audio_mix', () => {
      const store = useBridgeConnectionStore();
      const { client, emit } = fakeClient();
      store.connect(client);
      for (const state of ['ready', 'running', 'stopping'] as const) {
        emit(connectedWith(['audio_mix'], state));
        expect(store.mixesAudio, state).toBe(true);
      }
      emit(connectedWith(['audio_mix'], 'connected'));
      expect(store.mixesAudio).toBe(false);
      emit(connectedWith(['audio_mix'], 'error'));
      expect(store.mixesAudio).toBe(false);
      emit(connectedWith([], 'ready'));
      expect(store.mixesAudio).toBe(false);
      emit({ status: 'offline', attempt: 1 });
      expect(store.mixesAudio).toBe(false);
    });

    it('reports overlay sounds and the loaded project', () => {
      const store = useBridgeConnectionStore();
      const { client, emit } = fakeClient();
      store.connect(client);
      emit(connectedWith(['audio_mix'], 'ready'));
      expect(store.playsOverlaySounds).toBe(false);
      expect(store.loadedProjectId).toBe('project-1');
      emit(connectedWith(['audio_mix', 'overlay_sounds'], 'ready'));
      expect(store.playsOverlaySounds).toBe(true);
      emit({ status: 'offline', attempt: 1 });
      expect(store.loadedProjectId).toBeNull();
    });

    it('reports whether Bridge fades between scenes', () => {
      const store = useBridgeConnectionStore();
      const { client, emit } = fakeClient();
      store.connect(client);
      emit(connectedWith(['audio_mix'], 'ready'));
      expect(store.playsTransitions).toBe(false);
      emit(connectedWith(['scene_transitions'], 'ready'));
      expect(store.playsTransitions).toBe(true);
      emit({ status: 'offline', attempt: 1 });
      expect(store.playsTransitions).toBe(false);
    });

    it('reports whether Bridge draws web pages and plays their sound', () => {
      const store = useBridgeConnectionStore();
      const { client, emit } = fakeClient();
      store.connect(client);
      emit(connectedWith(['audio_mix'], 'ready'));
      expect(store.drawsBrowserSources).toBe(false);
      expect(store.playsBrowserAudio).toBe(false);
      emit(connectedWith(['browser_source'], 'ready'));
      expect(store.drawsBrowserSources).toBe(true);
      expect(store.playsBrowserAudio).toBe(false);
      emit(connectedWith(['browser_source', 'browser_audio'], 'ready'));
      expect(store.playsBrowserAudio).toBe(true);
      emit({ status: 'offline', attempt: 1 });
      expect(store.drawsBrowserSources).toBe(false);
      expect(store.playsBrowserAudio).toBe(false);
    });

    it('reports the monitor, system audio and the last monitor.state', () => {
      const store = useBridgeConnectionStore();
      const { client, emit } = fakeClient();
      store.connect(client);
      emit(connectedWith(['audio_mix'], 'ready'));
      expect(store.playsMonitor).toBe(false);
      expect(store.playsSystemAudio).toBe(false);
      expect(store.monitor).toBeNull();
      emit({
        ...connectedWith(['audio_mix', 'audio_monitor', 'system_audio'], 'ready'),
        monitor: monitorState.payload,
      });
      expect(store.playsMonitor).toBe(true);
      expect(store.playsSystemAudio).toBe(true);
      expect(store.monitor?.state).toBe('failed');
      emit({ status: 'offline', attempt: 1 });
      expect(store.playsMonitor).toBe(false);
      expect(store.monitor).toBeNull();
    });

    it('keeps a levels listener across reconnects until it unsubscribes', () => {
      const store = useBridgeConnectionStore();
      const listener = vi.fn();
      const stop = store.onAudioLevels(listener);
      const first = fakeClient();
      store.connect(first.client);
      first.levels(audioLevels.payload);
      expect(listener).toHaveBeenCalledTimes(1);

      store.disconnect();
      expect(first.levelListeners.size).toBe(0);
      const second = fakeClient();
      store.connect(second.client);
      second.levels(audioLevels.payload);
      expect(listener).toHaveBeenCalledTimes(2);

      stop();
      second.levels(audioLevels.payload);
      expect(listener).toHaveBeenCalledTimes(2);
    });

    it('keeps a voice-ended listener across reconnects until it unsubscribes', () => {
      const store = useBridgeConnectionStore();
      const listener = vi.fn();
      const stop = store.onVoiceEnded(listener);
      const first = fakeClient();
      store.connect(first.client);
      first.voiceEnded(overlayVoiceEnded.payload);
      expect(listener).toHaveBeenCalledWith(overlayVoiceEnded.payload);

      store.disconnect();
      expect(first.endedListeners.size).toBe(0);
      const second = fakeClient();
      store.connect(second.client);
      second.voiceEnded(overlayVoiceEnded.payload);
      expect(listener).toHaveBeenCalledTimes(2);

      stop();
      second.voiceEnded(overlayVoiceEnded.payload);
      expect(listener).toHaveBeenCalledTimes(2);
    });
  });
});
