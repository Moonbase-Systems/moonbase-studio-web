import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { BridgeConnectionState } from '../application/bridge-connection';
import { bridgeHello, devicesChanged, rtmpState, sessionState } from '../models/bridge/examples.generated';
import type { BridgeClient } from '../ports/bridge-client';
import { portOk } from '../ports/result';
import { useBridgeConnectionStore } from './bridge-connection.store';
import { useStudioSessionStore } from './studio-session.store';

const fakeClient = () => {
  let state: BridgeConnectionState = { status: 'stopped' };
  const listeners = new Set<(next: BridgeConnectionState) => void>();
  const client: BridgeClient = {
    start: vi.fn(() => emit({ status: 'offline', attempt: 0 })),
    stop: vi.fn(() => emit({ status: 'stopped' })),
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    send: vi.fn(() => Promise.resolve(portOk(undefined))),
  };
  function emit(next: BridgeConnectionState) {
    state = next;
    for (const listener of listeners) {
      listener(next);
    }
  }
  return { client, emit, listeners };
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
});
