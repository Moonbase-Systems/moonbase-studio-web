import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';

import { useTourStore } from '../../../tour/app/store/tour.store';
import type { BridgeConnectionState } from '../application/bridge-connection';
import type { RecordingStatePayload } from '../models/bridge/contract.generated';
import { bridgeHello, recordingState, recordingStateError, sessionState } from '../models/bridge/examples.generated';
import type { BridgeClient, BridgeCommandError } from '../ports/bridge-client';
import { portErr, portOk } from '../ports/result';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../store/bridge-project-sync.store';
import { useBridgeRecording } from './useBridgeRecording';
import { useBridgeStream } from './useBridgeStream';

const localState = ref('idle');
vi.mock('./useStudioRecording', () => ({ useStudioRecording: () => ({ state: localState }) }));

const idle: RecordingStatePayload = { state: 'idle', since: '2026-12-16T14:00:00Z', lowDisk: false };

const connected = (
  recording: RecordingStatePayload | null,
  features: string[] = ['recording'],
): BridgeConnectionState => ({
  status: 'connected',
  hello: { ...bridgeHello.payload, capabilities: { ...bridgeHello.payload.capabilities, features } },
  session: sessionState.payload,
  rtmp: null,
  devices: [],
  stats: [],
  sourceErrors: {},
  monitor: null,
  recording,
  benchmark: null,
  media: null,
  modules: null,
  plugins: null,
  hotkeys: null,
  windows: null,
});

const setup = (answer: () => ReturnType<BridgeClient['send']> = () => Promise.resolve(portOk(undefined))) => {
  const store = useBridgeConnectionStore();
  let listener: ((state: BridgeConnectionState) => void) | null = null;
  const send = vi.fn(answer);
  const client = {
    getState: () => ({ status: 'stopped' }) as BridgeConnectionState,
    subscribe: (next: (state: BridgeConnectionState) => void) => {
      listener = next;
      return () => undefined;
    },
    subscribeAudioLevels: () => () => undefined,
    subscribeVoiceEnded: () => () => undefined,
    subscribeDirectorState: () => () => undefined,
    start: () => undefined,
    stop: () => undefined,
    send,
  } as unknown as BridgeClient;
  store.connect(client);
  const sync = useBridgeProjectSyncStore();
  sync.set({ ...sync.state, connected: true, local: 5, bridge: 5 });
  const emit = (state: BridgeConnectionState) => listener?.(state);
  return { emit, send, sync, scope: effectScope() };
};

describe('useBridgeRecording', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localState.value = 'idle';
  });

  it('sends the Record button to Bridge when it advertises recording', () => {
    const { emit, send, scope } = setup();
    emit(connected(idle));
    const startLocal = vi.fn();
    scope.run(() => useBridgeRecording().record(startLocal));
    expect(send).toHaveBeenCalledWith('recording.start', {});
    expect(startLocal).not.toHaveBeenCalled();
  });

  it('leaves the Record button to the browser without the flag', () => {
    const { emit, send, scope } = setup();
    emit(connected(null, []));
    const startLocal = vi.fn();
    scope.run(() => useBridgeRecording().record(startLocal));
    expect(startLocal).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
  });

  it('leaves it to the browser while a browser recording runs', () => {
    const { emit, send, scope } = setup();
    emit(connected(idle));
    localState.value = 'recording';
    const startLocal = vi.fn();
    scope.run(() => useBridgeRecording().record(startLocal));
    expect(startLocal).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
  });

  it('does not start from a tab Bridge does not have the document of', () => {
    const { emit, send, sync, scope } = setup();
    sync.set({ ...sync.state, local: 6 });
    emit(connected(idle));
    const recording = scope.run(() => useBridgeRecording());
    recording?.start();
    expect(send).not.toHaveBeenCalled();
    expect(recording?.recordDisabled.value).toBe(true);
  });

  it('stops only while a file is being opened or written', async () => {
    const { emit, send, scope } = setup();
    const recording = scope.run(() => useBridgeRecording());
    emit(connected(idle));
    recording?.stop();
    expect(send).not.toHaveBeenCalled();
    emit(connected(recordingState.payload));
    recording?.stop();
    expect(send).toHaveBeenCalledWith('recording.stop', {});
  });

  it('waits for the answer before sending again', async () => {
    let finish: (value: Awaited<ReturnType<BridgeClient['send']>>) => void = () => undefined;
    const { emit, send, scope } = setup(() => new Promise((resolve) => (finish = resolve)));
    emit(connected(idle));
    const recording = scope.run(() => useBridgeRecording());
    recording?.start();
    recording?.start();
    expect(send).toHaveBeenCalledTimes(1);
    finish(portOk(undefined));
    await vi.waitFor(() => expect(recording?.pending.value).toBeNull());
  });

  it('tells the operator what to do when Bridge refuses the profile', async () => {
    const refusal: BridgeCommandError = {
      kind: 'rejected',
      code: 'recording_failed',
      message: 'x',
      details: { reason: 'profile_invalid', field: 'width' },
    };
    const { emit, scope } = setup(() => Promise.resolve(portErr(refusal)));
    emit(connected(idle));
    const recording = scope.run(() => useBridgeRecording());
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    recording?.start();
    await vi.waitFor(() => expect(recording?.notice.value).toMatchObject({ kind: 'error' }));
    expect(recording?.notice.value).toMatchObject({ failure: { reason: 'profile_invalid' } });
    recording?.closeNotice();
    expect(recording?.notice.value).toBeNull();
  });

  it('shows the error of the state, and a newer error again after it was closed', () => {
    const { emit, scope } = setup();
    emit(connected(recordingStateError.payload));
    const recording = scope.run(() => useBridgeRecording());
    expect(recording?.notice.value).toMatchObject({ kind: 'error', failure: { reason: 'disk_low' } });
    recording?.closeNotice();
    expect(recording?.notice.value).toBeNull();
    emit(connected({ ...recordingStateError.payload, since: '2026-12-16T15:00:00Z' }));
    expect(recording?.notice.value).toMatchObject({ kind: 'error' });
  });

  describe('opening the folder', () => {
    const withFolder = ['recording', 'recording_open_folder'];

    it('sends recording.openFolder with nothing in it, only with the flag', () => {
      const { emit, send, scope } = setup();
      emit(connected(idle, withFolder));
      const recording = scope.run(() => useBridgeRecording());
      expect(recording?.canOpenFolder.value).toBe(true);
      void recording?.openFolder();
      expect(send).toHaveBeenCalledWith('recording.openFolder', {});

      const older = setup();
      older.emit(connected(idle));
      const without = older.scope.run(() => useBridgeRecording());
      expect(without?.canOpenFolder.value).toBe(false);
      void without?.openFolder();
      expect(older.send).not.toHaveBeenCalled();
    });

    it('waits for the answer before sending again', async () => {
      let finish: (value: Awaited<ReturnType<BridgeClient['send']>>) => void = () => undefined;
      const { emit, send, scope } = setup(() => new Promise((resolve) => (finish = resolve)));
      emit(connected(idle, withFolder));
      const recording = scope.run(() => useBridgeRecording());
      void recording?.openFolder();
      void recording?.openFolder();
      expect(send).toHaveBeenCalledTimes(1);
      expect(recording?.openFolderPending.value).toBe(true);
      finish(portOk(undefined));
      await vi.waitFor(() => expect(recording?.openFolderPending.value).toBe(false));
      expect(recording?.openFolderError.value).toBeNull();
    });

    it('keeps a refusal to itself: no notice, no Retry that would start a recording', async () => {
      const refusal: BridgeCommandError = {
        kind: 'rejected',
        code: 'recording_failed',
        message: 'x',
        details: { reason: 'folder_unavailable' },
      };
      const { emit, scope } = setup(() => Promise.resolve(portErr(refusal)));
      emit(connected(idle, withFolder));
      const recording = scope.run(() => useBridgeRecording());
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      void recording?.openFolder();
      await vi.waitFor(() => expect(recording?.openFolderError.value).toBe('missing'));
      expect(recording?.notice.value).toBeNull();
      // The next attempt clears the old error.
      void recording?.openFolder();
      expect(recording?.openFolderError.value).toBeNull();
    });

    it('tells apart a Bridge that did not answer', async () => {
      const { emit, scope } = setup(() => Promise.resolve(portErr({ kind: 'not-connected' })));
      emit(connected(idle, withFolder));
      const recording = scope.run(() => useBridgeRecording());
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      void recording?.openFolder();
      await vi.waitFor(() => expect(recording?.openFolderError.value).toBe('no_answer'));
    });
  });

  it('names the saved file only after this tab saw the recording end', async () => {
    const { emit, scope } = setup();
    // A fresh tab meets an idle Bridge that names last week's file, also when the snapshot
    // arrives after the tab started to look.
    emit(connected(null));
    const recording = scope.run(() => useBridgeRecording());
    emit(connected({ ...idle, file: 'old.mkv', folder: '/v' }));
    await nextTick();
    expect(recording?.notice.value).toBeNull();

    emit(connected({ ...recordingState.payload }));
    await vi.waitFor(() => expect(recording?.controls.value.active).toBe(true));
    emit(connected({ ...idle, file: 'Wywiad-20261216-143012.mkv', folder: '/v' }));
    await vi.waitFor(() =>
      expect(recording?.notice.value).toEqual({ kind: 'saved', file: 'Wywiad-20261216-143012.mkv', folder: '/v' }),
    );
    recording?.closeNotice();
    expect(recording?.notice.value).toBeNull();
  });

  it('rehearses both outputs while a tour teaches them, and sends nothing to Bridge', () => {
    const { emit, send, scope } = setup();
    emit(connected(idle));
    useTourStore().registerDevice(() => ({ touring: true, rehearsal: true }));
    scope.run(() => {
      const [stream, recording] = [useBridgeStream(), useBridgeRecording()];
      const startLocal = vi.fn();
      void stream.send('start');
      recording.record(startLocal);
      expect(stream.stream.value).toMatchObject({ status: 'live', canStop: true });
      expect(stream.since.value).not.toBeNull();
      expect(recording.controls.value).toMatchObject({ status: 'recording', canStop: true });
      void stream.send('resume');
      void stream.send('stop');
      recording.stop();
      expect(stream.stream.value.active).toBe(false);
      expect(recording.controls.value.active).toBe(false);
      expect(recording.notice.value).toBeNull();
      expect(startLocal).not.toHaveBeenCalled();
    });
    expect(send).not.toHaveBeenCalled();
  });

  it('starts nothing in a tour that does not teach the output', () => {
    const { emit, send, scope } = setup();
    useTourStore().registerDevice(() => ({ touring: true, rehearsal: false }));
    const startLocal = vi.fn();
    for (const features of [['recording'], []]) {
      emit(connected(idle, features));
      scope.run(() => {
        const [stream, recording] = [useBridgeStream(), useBridgeRecording()];
        void stream.send('start');
        void stream.send('resume');
        recording.record(startLocal);
        recording.start();
        expect(recording.recordDisabled.value).toBe(true);
        expect(stream.stream.value.canStart).toBe(false);
      });
    }
    expect(startLocal).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('stops a real output also while the device says it is in its tour', () => {
    const { emit, send, scope } = setup();
    const tours = useTourStore();
    tours.registerDevice(() => ({ touring: true, rehearsal: true }));
    tours.registerBroadcast(() => ({ streaming: true, recording: true }));
    emit(connected({ ...idle, state: 'recording' }));
    scope.run(() => {
      void useBridgeStream().send('stop');
      useBridgeRecording().stop();
    });
    expect(send).toHaveBeenNthCalledWith(1, 'stream.stop', {});
    expect(send).toHaveBeenNthCalledWith(2, 'recording.stop', {});
  });
});
