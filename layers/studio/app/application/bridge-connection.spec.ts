import { describe, expect, it } from 'vitest';

import type { BridgeHello, HealthResponse, ServerFrame } from '../models/bridge/contract.generated';
import {
  benchmarkStateCompleted,
  benchmarkStateRunning,
  bridgeHello,
  devicesChanged,
  health,
  hotkeysState,
  hotkeysStateSystemKeys,
  mediaState,
  monitorState,
  recordingState,
  recordingStateError,
  rtmpState,
  sessionState,
  sourceError,
  sourceErrorAssetMissing,
  sourceRecovered,
} from '../models/bridge/examples.generated';
import {
  backoffDelay,
  type BridgeConnectionEvent,
  type BridgeConnectionState,
  CLOSE_CONTRACT_MISMATCH,
  createBridgeConnectionState,
  INCOMPATIBLE_PROBE_MS,
  isBridgeSessionUsable,
  reduceBridgeConnection,
  RUNTIME_STATS_KEPT,
} from './bridge-connection';

const run = (events: BridgeConnectionEvent[], from: BridgeConnectionState = createBridgeConnectionState()) => {
  let state = from;
  let effects: ReturnType<typeof reduceBridgeConnection>['effects'] = [];
  for (const event of events) {
    const step = reduceBridgeConnection(state, event);
    state = step.state;
    effects = step.effects;
  }
  return { state, effects };
};

const otherMajorHealth: HealthResponse = { ...health, bridgeVersion: '2.0.0', contract: { major: 2, minor: 0 } };
const otherMajorHello: BridgeHello = {
  ...bridgeHello.payload,
  bridgeVersion: '2.0.0',
  contract: { major: 2, minor: 0 },
};

const handshake: BridgeConnectionEvent[] = [
  { kind: 'start' },
  { kind: 'probe_ok', health },
  { kind: 'frame', frame: bridgeHello },
  { kind: 'hello_acked' },
];

describe('bridge connection', () => {
  it('probes at once on start', () => {
    expect(run([{ kind: 'start' }])).toEqual({
      state: { status: 'offline', attempt: 0 },
      effects: [{ kind: 'probe', delayMs: 0 }],
    });
  });

  it('backs off while Bridge does not answer', () => {
    const delays: number[] = [];
    let state = run([{ kind: 'start' }]).state;
    for (let index = 0; index < 6; index += 1) {
      const step = reduceBridgeConnection(state, { kind: 'probe_failed' });
      state = step.state;
      delays.push(...step.effects.flatMap((effect) => (effect.kind === 'probe' ? [effect.delayMs] : [])));
    }
    expect(delays).toEqual([1000, 2000, 5000, 10_000, 10_000, 10_000]);
    expect(state).toEqual({ status: 'offline', attempt: 6 });
    expect(backoffDelay(0)).toBe(1000);
  });

  it('opens the socket after a compatible health answer', () => {
    expect(run([{ kind: 'start' }, { kind: 'probe_ok', health }])).toEqual({
      state: { status: 'connecting', health },
      effects: [{ kind: 'open_socket' }],
    });
  });

  it('answers bridge.hello with hello and connects on ack', () => {
    const greeted = run(handshake.slice(0, 3));
    expect(greeted.state.status).toBe('handshaking');
    expect(greeted.effects).toEqual([{ kind: 'send_hello' }]);

    const { state } = run(handshake);
    expect(state).toEqual({
      status: 'connected',
      hello: bridgeHello.payload,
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
    });
    // The handshake alone is not enough: Bridge has no project yet.
    expect(isBridgeSessionUsable(state)).toBe(false);
  });

  it('is usable once Bridge reports a loaded project', () => {
    const at = (value: 'connected' | 'ready' | 'running' | 'stopping') =>
      run([...handshake, { kind: 'frame', frame: { type: 'session.state', payload: { state: value, revision: 1 } } }])
        .state;
    expect(isBridgeSessionUsable(at('connected'))).toBe(false);
    expect(isBridgeSessionUsable(at('ready'))).toBe(true);
    expect(isBridgeSessionUsable(at('running'))).toBe(true);
    expect(isBridgeSessionUsable(at('stopping'))).toBe(false);
  });

  it('applies the snapshot after the handshake', () => {
    const { state } = run([
      ...handshake,
      { kind: 'frame', frame: sessionState },
      { kind: 'frame', frame: rtmpState },
      { kind: 'frame', frame: devicesChanged },
    ]);
    expect(state).toMatchObject({
      status: 'connected',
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
  });

  it('takes the newest hotkeys.state, also one sent after the system dialog is answered', () => {
    const waiting = { ...hotkeysStateSystemKeys.payload, bindings: [] };
    const { state } = run([
      ...handshake,
      { kind: 'frame', frame: { type: 'hotkeys.state', payload: waiting } },
      { kind: 'frame', frame: hotkeysStateSystemKeys },
    ]);
    expect(state.status === 'connected' && state.hotkeys).toEqual(hotkeysStateSystemKeys.payload);
  });

  it('ignores snapshot frames before the handshake ends', () => {
    const before = run(handshake.slice(0, 3)).state;
    expect(run([{ kind: 'frame', frame: sessionState }], before).state).toBe(before);
  });

  it('does not open a socket when health reports another major', () => {
    expect(run([{ kind: 'start' }, { kind: 'probe_ok', health: otherMajorHealth }])).toEqual({
      state: { status: 'incompatible', bridgeVersion: '2.0.0', contract: { major: 2, minor: 0 } },
      effects: [{ kind: 'probe', delayMs: INCOMPATIBLE_PROBE_MS }],
    });
  });

  it('closes without hello when bridge.hello reports another major', () => {
    const { state, effects } = run([
      { kind: 'start' },
      { kind: 'probe_ok', health },
      { kind: 'frame', frame: { type: 'bridge.hello', payload: otherMajorHello } },
    ]);
    expect(state).toEqual({ status: 'incompatible', bridgeVersion: '2.0.0', contract: { major: 2, minor: 0 } });
    expect(effects).toEqual([{ kind: 'close_socket' }, { kind: 'probe', delayMs: INCOMPATIBLE_PROBE_MS }]);
  });

  it('treats contract_mismatch and close 4001 as incompatible', () => {
    const rejected = run([...handshake.slice(0, 3), { kind: 'hello_rejected', code: 'contract_mismatch' }]);
    expect(rejected.state.status).toBe('incompatible');

    const closed = run([...handshake.slice(0, 3), { kind: 'socket_closed', code: CLOSE_CONTRACT_MISMATCH }]);
    expect(closed.state).toEqual({
      status: 'incompatible',
      bridgeVersion: bridgeHello.payload.bridgeVersion,
      contract: bridgeHello.payload.contract,
    });
  });

  it('connects again once an updated Bridge answers health', () => {
    const incompatible = run([{ kind: 'start' }, { kind: 'probe_ok', health: otherMajorHealth }]).state;
    expect(run([{ kind: 'probe_ok', health }], incompatible).state.status).toBe('connecting');
    expect(run([{ kind: 'probe_failed' }], incompatible).state).toEqual({ status: 'offline', attempt: 1 });
  });

  it('keeps the window list Bridge sent and forgets it on a new connection', () => {
    const window = {
      id: 'window:chrome.exe:Chrome_WidgetWin_1:0x10',
      title: 'Docs',
      app: 'chrome.exe',
      width: 1280,
      height: 720,
    };
    const listed: BridgeConnectionEvent = {
      kind: 'frame',
      frame: { type: 'windows.listed', payload: { windows: [window] } },
    };
    const { state } = run([...handshake, listed]);
    expect(state.status === 'connected' && state.windows).toEqual([window]);

    const again = run([{ kind: 'socket_closed', code: 1006 }, ...handshake.slice(1)], state).state;
    expect(again.status === 'connected' && again.windows).toBeNull();
  });

  it('goes offline and probes again when the socket drops', () => {
    const { state, effects } = run([...handshake, { kind: 'socket_closed', code: 1006 }]);
    expect(state).toEqual({ status: 'offline', attempt: 1 });
    expect(effects).toEqual([{ kind: 'probe', delayMs: 1000 }]);
    expect(isBridgeSessionUsable(state)).toBe(false);
  });

  it('closes and retries after a handshake timeout or another hello error', () => {
    for (const event of [
      { kind: 'handshake_timeout' },
      { kind: 'hello_rejected', code: 'timeout' },
    ] satisfies BridgeConnectionEvent[]) {
      const { state, effects } = run([...handshake.slice(0, 3), event]);
      expect(state).toEqual({ status: 'offline', attempt: 1 });
      expect(effects).toEqual([{ kind: 'close_socket' }, { kind: 'probe', delayMs: 1000 }]);
    }
  });

  it('stops from any state and ignores late events', () => {
    const { state, effects } = run([...handshake, { kind: 'stop' }]);
    expect(state).toEqual({ status: 'stopped' });
    expect(effects).toEqual([{ kind: 'cancel_probe' }, { kind: 'close_socket' }]);
    expect(
      run(
        [
          { kind: 'socket_closed', code: 1006 },
          { kind: 'probe_ok', health },
        ],
        state,
      ).state,
    ).toEqual({
      status: 'stopped',
    });
  });
});

describe('runtime stats', () => {
  const sample = (at: string, fps: number | null) => ({
    type: 'runtime.stats' as const,
    payload: {
      at,
      fps,
      bitrateKbps: 4500,
      speed: 1,
      droppedFrames: 0,
      cpuPercent: 12,
      memoryBytes: 1_000_000,
    },
  });

  const connectedState = (): BridgeConnectionState => ({
    status: 'connected',
    hello: bridgeHello.payload,
    session: { state: 'running', revision: 1 },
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

  it('stores monitor.state and clears it with a new handshake', () => {
    const state = reduceBridgeConnection(connectedState(), { kind: 'frame', frame: monitorState }).state;
    expect(state.status === 'connected' && state.monitor).toEqual(monitorState.payload);

    const again = run(
      [
        { kind: 'socket_closed', code: 1006 },
        { kind: 'probe_ok', health },
        { kind: 'frame', frame: bridgeHello },
        { kind: 'hello_acked' },
      ],
      state,
    ).state;
    expect(again.status === 'connected' && again.monitor).toBeNull();
  });

  it('stores recording.state and clears it with a new handshake', () => {
    const state = reduceBridgeConnection(connectedState(), { kind: 'frame', frame: recordingState }).state;
    expect(state.status === 'connected' && state.recording).toEqual(recordingState.payload);

    const later = reduceBridgeConnection(state, { kind: 'frame', frame: recordingStateError }).state;
    expect(later.status === 'connected' && later.recording?.state).toBe('error');

    const again = run(
      [
        { kind: 'socket_closed', code: 1006 },
        { kind: 'probe_ok', health },
        { kind: 'frame', frame: bridgeHello },
        { kind: 'hello_acked' },
      ],
      state,
    ).state;
    expect(again.status === 'connected' && again.recording).toBeNull();
  });

  it('stores media.state as the whole list and clears it with a new handshake', () => {
    const state = reduceBridgeConnection(connectedState(), { kind: 'frame', frame: mediaState }).state;
    expect(state.status === 'connected' && state.media).toEqual(mediaState.payload.films);

    const later = reduceBridgeConnection(state, {
      kind: 'frame',
      frame: { type: 'media.state', payload: { films: [] } },
    }).state;
    expect(later.status === 'connected' && later.media).toEqual([]);

    const again = run(
      [
        { kind: 'socket_closed', code: 1006 },
        { kind: 'probe_ok', health },
        { kind: 'frame', frame: bridgeHello },
        { kind: 'hello_acked' },
      ],
      state,
    ).state;
    expect(again.status === 'connected' && again.media).toBeNull();
  });

  it('stores director.modules.state as the whole list and clears it with a new handshake', () => {
    const frame: ServerFrame = {
      type: 'director.modules.state',
      payload: {
        modules: [{ id: 'face', version: '1.0.0', state: 'downloading', progress: 0.4, sizeBytes: 100, signals: [] }],
      },
    };
    const state = reduceBridgeConnection(connectedState(), { kind: 'frame', frame }).state;
    expect(state.status === 'connected' && state.modules).toEqual([
      { id: 'face', version: '1.0.0', state: 'downloading', progress: 0.4, sizeBytes: 100, signals: [] },
    ]);

    const again = run(
      [
        { kind: 'socket_closed', code: 1006 },
        { kind: 'probe_ok', health },
        { kind: 'frame', frame: bridgeHello },
        { kind: 'hello_acked' },
      ],
      state,
    ).state;
    expect(again.status === 'connected' && again.modules).toBeNull();
  });

  it('stores hotkeys.state and clears it with a new handshake', () => {
    const state = reduceBridgeConnection(connectedState(), { kind: 'frame', frame: hotkeysState }).state;
    expect(state.status === 'connected' && state.hotkeys).toEqual(hotkeysState.payload);

    const again = run(
      [
        { kind: 'socket_closed', code: 1006 },
        { kind: 'probe_ok', health },
        { kind: 'frame', frame: bridgeHello },
        { kind: 'hello_acked' },
      ],
      state,
    ).state;
    expect(again.status === 'connected' && again.hotkeys).toBeNull();
  });

  it('ignores media.state before the handshake is done', () => {
    const state = reduceBridgeConnection({ status: 'offline', attempt: 0 }, { kind: 'frame', frame: mediaState }).state;
    expect(state).toEqual({ status: 'offline', attempt: 0 });
  });

  it('stores benchmark.state, keeps the newest, and clears it with a new handshake', () => {
    const running = reduceBridgeConnection(connectedState(), { kind: 'frame', frame: benchmarkStateRunning }).state;
    expect(running.status === 'connected' && running.benchmark?.state).toBe('running');

    const done = reduceBridgeConnection(running, { kind: 'frame', frame: benchmarkStateCompleted }).state;
    expect(done.status === 'connected' && done.benchmark?.result?.adapter).toBe('AMD Radeon RX 9070 XT');

    const again = run(
      [
        { kind: 'socket_closed', code: 1006 },
        { kind: 'probe_ok', health },
        { kind: 'frame', frame: bridgeHello },
        { kind: 'hello_acked' },
      ],
      done,
    ).state;
    expect(again.status === 'connected' && again.benchmark).toBeNull();
  });

  it('ignores benchmark.state before the handshake is done', () => {
    const before: BridgeConnectionState = { status: 'handshaking', hello: bridgeHello.payload };
    expect(reduceBridgeConnection(before, { kind: 'frame', frame: benchmarkStateRunning }).state).toBe(before);
  });

  it('ignores recording.state before the handshake is done', () => {
    const before: BridgeConnectionState = { status: 'handshaking', hello: bridgeHello.payload };
    expect(reduceBridgeConnection(before, { kind: 'frame', frame: recordingState }).state).toBe(before);
  });

  it('ignores monitor.state before the handshake is done', () => {
    const before: BridgeConnectionState = { status: 'handshaking', hello: bridgeHello.payload };
    expect(reduceBridgeConnection(before, { kind: 'frame', frame: monitorState }).state).toBe(before);
  });

  it('keeps the last minute of samples', () => {
    let state = connectedState();
    for (let index = 0; index < RUNTIME_STATS_KEPT + 5; index += 1) {
      state = reduceBridgeConnection(state, { kind: 'frame', frame: sample(String(index), 30) }).state;
    }
    expect(state.status === 'connected' && state.stats.length).toBe(RUNTIME_STATS_KEPT);
    expect(state.status === 'connected' && state.stats[0]?.at).toBe('5');
  });

  it('drops the samples when the stream is over', () => {
    let state = reduceBridgeConnection(connectedState(), { kind: 'frame', frame: sample('1', null) }).state;
    state = reduceBridgeConnection(state, {
      kind: 'frame',
      frame: { type: 'session.state', payload: { state: 'stopping', revision: 1 } },
    }).state;
    expect(state.status === 'connected' && state.stats.length).toBe(1);
    state = reduceBridgeConnection(state, {
      kind: 'frame',
      frame: { type: 'session.state', payload: { state: 'ready', revision: 1 } },
    }).state;
    expect(state.status === 'connected' && state.stats).toEqual([]);
  });
});

describe('runtime stats during a recording', () => {
  const sample = {
    type: 'runtime.stats' as const,
    payload: {
      at: '1',
      fps: 30,
      bitrateKbps: 4500,
      speed: 1,
      droppedFrames: 0,
      cpuPercent: 12,
      memoryBytes: 1_000_000,
    },
  };
  const idle = {
    type: 'recording.state' as const,
    payload: { state: 'idle' as const, since: '2026-12-16T14:31:00Z', lowDisk: false },
  };
  const ready = (): BridgeConnectionState => ({
    status: 'connected',
    hello: bridgeHello.payload,
    session: { state: 'ready', revision: 1 },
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

  it('keeps the samples while only a recording runs, and drops them when it ends', () => {
    let state = reduceBridgeConnection(ready(), {
      kind: 'frame',
      frame: recordingState,
    }).state;
    state = reduceBridgeConnection(state, { kind: 'frame', frame: sample }).state;
    // The session reports again (Bridge does so while a recording ends and on every change).
    state = reduceBridgeConnection(state, {
      kind: 'frame',
      frame: { type: 'session.state', payload: { state: 'ready', revision: 1 } },
    }).state;
    expect(state.status === 'connected' && state.stats.length).toBe(1);

    state = reduceBridgeConnection(state, { kind: 'frame', frame: idle }).state;
    expect(state.status === 'connected' && state.stats).toEqual([]);
  });

  it('keeps the samples of a stream when the recording ends', () => {
    const running: BridgeConnectionState = {
      ...(ready() as Extract<BridgeConnectionState, { status: 'connected' }>),
      session: { state: 'running', revision: 1 },
    };
    let state = reduceBridgeConnection(running, { kind: 'frame', frame: sample }).state;
    state = reduceBridgeConnection(state, { kind: 'frame', frame: idle }).state;
    expect(state.status === 'connected' && state.stats.length).toBe(1);
  });
});

describe('source errors', () => {
  const connectedState = (): BridgeConnectionState => ({
    status: 'connected',
    hello: bridgeHello.payload,
    session: { state: 'ready', revision: 1 },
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

  const errors = (state: BridgeConnectionState) => (state.status === 'connected' ? state.sourceErrors : null);

  it('keeps an open report per source until it recovers', () => {
    let state = reduceBridgeConnection(connectedState(), { kind: 'frame', frame: sourceErrorAssetMissing }).state;
    state = reduceBridgeConnection(state, { kind: 'frame', frame: sourceError }).state;
    expect(Object.keys(errors(state) ?? {}).sort()).toEqual(['src-1', 'src-logo']);
    expect(errors(state)?.['src-logo']?.code).toBe('asset_missing');

    state = reduceBridgeConnection(state, { kind: 'frame', frame: sourceRecovered }).state;
    expect(Object.keys(errors(state) ?? {})).toEqual(['src-logo']);
  });

  it('ignores a recovery for a source without a report', () => {
    const before = connectedState();
    expect(reduceBridgeConnection(before, { kind: 'frame', frame: sourceRecovered }).state).toBe(before);
  });
});
