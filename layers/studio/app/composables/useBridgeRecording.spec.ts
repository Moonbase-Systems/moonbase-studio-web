import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';

import type { BridgeConnectionState } from '../application/bridge-connection';
import type { RecordingStatePayload } from '../models/bridge/contract.generated';
import { bridgeHello, recordingState, recordingStateError, sessionState } from '../models/bridge/examples.generated';
import type { BridgeClient, BridgeCommandError } from '../ports/bridge-client';
import { portErr, portOk } from '../ports/result';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../store/bridge-project-sync.store';
import { useBridgeRecording } from './useBridgeRecording';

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
});
