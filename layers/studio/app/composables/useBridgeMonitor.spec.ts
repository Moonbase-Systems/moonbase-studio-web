import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope } from 'vue';

import type { BridgeConnectionState } from '../application/bridge-connection';
import { MONITOR_HOLD_MS } from '../application/bridge-monitor';
import { bridgeHello, health, sessionState } from '../models/bridge/examples.generated';
import type { BridgeClient } from '../ports/bridge-client';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useBridgeMonitor } from './useBridgeMonitor';

const connected = (): BridgeConnectionState => ({
  status: 'connected',
  hello: { ...bridgeHello.payload, capabilities: { ...bridgeHello.payload.capabilities, features: ['audio_monitor'] } },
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

describe('useBridgeMonitor', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = () => {
    const store = useBridgeConnectionStore();
    let listener: ((state: BridgeConnectionState) => void) | null = null;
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
      send: async () => ({ ok: true }),
    } as unknown as BridgeClient;
    store.connect(client);
    const scope = effectScope();
    const split = scope.run(() => useBridgeMonitor(() => sessionState.payload.projectId ?? null))!;
    return { split, scope, emit: (state: BridgeConnectionState) => listener?.(state) };
  };

  it('hands the monitor back to the browser after the hold when Bridge does not return', () => {
    const { split, scope, emit } = setup();
    emit(connected());
    expect(split.value.player).toBe('bridge');

    emit({ status: 'offline', attempt: 1 });
    expect(split.value.player).toBe('bridge');
    vi.advanceTimersByTime(MONITOR_HOLD_MS - 1);
    expect(split.value.player).toBe('bridge');
    vi.advanceTimersByTime(1);
    expect(split.value.player).toBe('browser');
    scope.stop();
  });

  it('does not hand it back when Bridge returns in time', () => {
    const { split, scope, emit } = setup();
    emit(connected());
    emit({ status: 'offline', attempt: 1 });
    vi.advanceTimersByTime(MONITOR_HOLD_MS - 1000);
    emit({ status: 'connecting', health });
    emit({ status: 'handshaking', hello: bridgeHello.payload });
    emit(connected());
    vi.advanceTimersByTime(MONITOR_HOLD_MS * 2);
    expect(split.value.player).toBe('bridge');
    scope.stop();
  });

  it('does not skip a state: a failed probe after a closed socket gives the browser', () => {
    const { split, scope, emit } = setup();
    emit(connected());
    emit({ status: 'offline', attempt: 1 });
    expect(split.value.player).toBe('bridge');
    emit({ status: 'offline', attempt: 2 });
    expect(split.value.player).toBe('browser');
    scope.stop();
  });

  it('cancels the timer with the scope', () => {
    const { split, scope, emit } = setup();
    emit(connected());
    emit({ status: 'offline', attempt: 1 });
    scope.stop();
    vi.advanceTimersByTime(MONITOR_HOLD_MS * 2);
    expect(split.value.player).toBe('bridge');
  });
});
