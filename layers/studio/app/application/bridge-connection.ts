import {
  type BenchmarkStatePayload,
  BRIDGE_CONTRACT,
  type BridgeHello,
  type Device,
  type DirectorModule,
  type DirectorPluginsStatePayload,
  type HealthResponse,
  type HotkeysStatePayload,
  type MediaFilm,
  type MonitorStatePayload,
  type RecordingStatePayload,
  type RtmpStatePayload,
  type RuntimeStats,
  type ServerFrame,
  type SessionStatePayload,
  type SourceError,
  type Version,
  type WindowInfo,
} from '../models/bridge/contract.generated';

/**
 * Connection to the local Bridge process, seen from one Studio tab.
 *
 * This is session state, not document data (ADR-010). Nothing here is written to `ProjectFile`.
 * The reducer has no I/O: the adapter performs the effects and feeds the results back as events.
 */
export type BridgeConnectionState =
  | { status: 'stopped' }
  /** `/health` did not answer. `attempt` counts failed probes since the last success. */
  | { status: 'offline'; attempt: number }
  /** `/health` answered with a compatible major. The socket is opening. */
  | { status: 'connecting'; health: HealthResponse }
  /** `bridge.hello` arrived and Studio sent `hello`. Waiting for `ack`. */
  | { status: 'handshaking'; hello: BridgeHello }
  | {
      status: 'connected';
      hello: BridgeHello;
      session: SessionStatePayload | null;
      rtmp: RtmpStatePayload | null;
      devices: Device[];
      /** Latest `runtime.stats` samples, oldest first, at most `RUNTIME_STATS_KEPT`. */
      stats: RuntimeStats[];
      /** Open `source.error` reports by source id. `source.recovered` removes one. */
      sourceErrors: Record<string, SourceError>;
      /** Last `windows.listed` answer, `null` until Studio asks (`windows.list`). */
      windows: WindowInfo[] | null;
      /** Last `monitor.state`, `null` until Bridge sent one. A new handshake clears it. */
      monitor: MonitorStatePayload | null;
      /**
       * Last `recording.state`, `null` until Bridge sent one (it repeats the newest after the
       * snapshot, so a Bridge without the `recording` feature keeps `null`). A new handshake
       * clears it.
       */
      recording: RecordingStatePayload | null;
      /**
       * Last `benchmark.state`, `null` until Bridge sent one (it repeats the newest after the
       * snapshot, so a finished result from an earlier run can arrive first). A new handshake
       * clears it.
       */
      benchmark: BenchmarkStatePayload | null;
      /**
       * The films Bridge holds, from the last `media.state` (contract 1.12): paused, stopped or
       * ended. A film not listed plays. `null` until Bridge sent one (it repeats the newest after
       * the snapshot, so a Bridge without `media_control` keeps `null`). A new handshake clears it.
       */
      media: MediaFilm[] | null;
      /**
       * The downloadable director packages, from the last `director.modules.state` (contract
       * 1.16). `null` until Bridge sent one (it repeats the newest after the snapshot, so a Bridge
       * without `director_modules` keeps `null`). A new handshake clears it.
       */
      modules: DirectorModule[] | null;
      /**
       * The director plugins of this computer, from the last `director.plugins.state` (contract 1.27).
       * `null` until Bridge sent one. A new handshake clears it.
       */
      plugins: DirectorPluginsStatePayload | null;
      /**
       * The global hotkeys Bridge keeps, from the last `hotkeys.state` (contract 1.19). `null`
       * until Bridge sent one (it repeats the newest after the snapshot, so a Bridge without
       * `global_hotkeys` keeps `null`). A new handshake clears it.
       */
      hotkeys: HotkeysStatePayload | null;
    }
  /** Bridge speaks another contract major. Studio does not talk to it. */
  | { status: 'incompatible'; bridgeVersion: string; contract: Version };

export type BridgeConnectionEvent =
  | { kind: 'start' }
  | { kind: 'stop' }
  | { kind: 'probe_ok'; health: HealthResponse }
  | { kind: 'probe_failed' }
  | { kind: 'frame'; frame: ServerFrame }
  | { kind: 'hello_acked' }
  /** `hello` was answered with `error`, or timed out (`code` is then `timeout`). */
  | { kind: 'hello_rejected'; code: string }
  | { kind: 'handshake_timeout' }
  | { kind: 'socket_closed'; code: number };

export type BridgeConnectionEffect =
  /** Fetch `/health` after `delayMs`. `0` means now. Replaces a probe already scheduled. */
  | { kind: 'probe'; delayMs: number }
  | { kind: 'cancel_probe' }
  | { kind: 'open_socket' }
  | { kind: 'send_hello' }
  | { kind: 'close_socket' };

export type BridgeConnectionStep = {
  state: BridgeConnectionState;
  effects: BridgeConnectionEffect[];
};

/** Samples kept for the monitor: one minute at one per second. */
export const RUNTIME_STATS_KEPT = 60;

/** Close code Bridge sends after `error contract_mismatch` (`CLOSE_CONTRACT_MISMATCH`). */
export const CLOSE_CONTRACT_MISMATCH = 4001;

/** Delay before the next probe after `attempt` failed probes in a row. */
export const PROBE_BACKOFF_MS = [1000, 2000, 5000, 10_000] as const;

/** Probe interval while Bridge speaks another major. The operator may update it meanwhile. */
export const INCOMPATIBLE_PROBE_MS = 30_000;

export const createBridgeConnectionState = (): BridgeConnectionState => ({ status: 'stopped' });

export const isContractCompatible = (bridge: Version, studio: Version = BRIDGE_CONTRACT): boolean =>
  bridge.major === studio.major;

const LONGEST_BACKOFF_MS = 10_000;

export const backoffDelay = (attempt: number): number => {
  const index = Math.min(Math.max(attempt, 1), PROBE_BACKOFF_MS.length) - 1;
  return PROBE_BACKOFF_MS[index] ?? LONGEST_BACKOFF_MS;
};

const stay = (state: BridgeConnectionState): BridgeConnectionStep => ({ state, effects: [] });

const goOffline = (attempt: number, effects: BridgeConnectionEffect[] = []): BridgeConnectionStep => ({
  state: { status: 'offline', attempt },
  effects: [...effects, { kind: 'probe', delayMs: backoffDelay(attempt) }],
});

const goIncompatible = (
  bridgeVersion: string,
  contract: Version,
  effects: BridgeConnectionEffect[] = [],
): BridgeConnectionStep => ({
  state: { status: 'incompatible', bridgeVersion, contract },
  effects: [...effects, { kind: 'probe', delayMs: INCOMPATIBLE_PROBE_MS }],
});

/** Version Bridge last reported, for the "update Bridge" message after a `4001`. */
const knownBridge = (state: BridgeConnectionState): { bridgeVersion: string; contract: Version } | null => {
  switch (state.status) {
    case 'connecting':
      return { bridgeVersion: state.health.bridgeVersion, contract: state.health.contract };
    case 'handshaking':
    case 'connected':
      return { bridgeVersion: state.hello.bridgeVersion, contract: state.hello.contract };
    case 'incompatible':
      return { bridgeVersion: state.bridgeVersion, contract: state.contract };
    default:
      return null;
  }
};

/** The recording holds the file open: Bridge refuses another project and the frame is in use. */
export const isRecordingBusy = (recording: Pick<RecordingStatePayload, 'state'> | null | undefined): boolean =>
  recording?.state === 'starting' || recording?.state === 'recording' || recording?.state === 'stopping';

/** Something on Bridge still produces runtime samples: a stream, or a recording. */
const runsGraph = (
  session: SessionStatePayload['state'] | undefined,
  recording: RecordingStatePayload | null,
): boolean => session === 'running' || session === 'stopping' || isRecordingBusy(recording);

const onFrame = (state: BridgeConnectionState, frame: ServerFrame): BridgeConnectionStep => {
  if (frame.type === 'bridge.hello') {
    if (state.status !== 'connecting') {
      return stay(state);
    }
    const hello = frame.payload;
    if (!isContractCompatible(hello.contract)) {
      return goIncompatible(hello.bridgeVersion, hello.contract, [{ kind: 'close_socket' }]);
    }
    return { state: { status: 'handshaking', hello }, effects: [{ kind: 'send_hello' }] };
  }

  if (state.status !== 'connected') {
    return stay(state);
  }

  switch (frame.type) {
    case 'session.state': {
      // A new stream starts a new graph. Samples from the last one end when nothing runs.
      const over = !runsGraph(frame.payload.state, state.recording);
      return stay({ ...state, session: frame.payload, stats: over ? [] : state.stats });
    }
    case 'runtime.stats':
      return stay({ ...state, stats: [...state.stats, frame.payload].slice(-RUNTIME_STATS_KEPT) });
    case 'rtmp.state':
      return stay({ ...state, rtmp: frame.payload });
    case 'monitor.state':
      return stay({ ...state, monitor: frame.payload });
    case 'recording.state': {
      // The samples stay while a recording runs, even with no stream (the session stays `ready`).
      const over = !runsGraph(state.session?.state, frame.payload);
      return stay({ ...state, recording: frame.payload, stats: over ? [] : state.stats });
    }
    case 'benchmark.state':
      return stay({ ...state, benchmark: frame.payload });
    case 'media.state':
      return stay({ ...state, media: frame.payload.films });
    case 'director.modules.state':
      return stay({ ...state, modules: frame.payload.modules });
    case 'director.plugins.state':
      return stay({ ...state, plugins: frame.payload });
    case 'hotkeys.state':
      return stay({ ...state, hotkeys: frame.payload });
    case 'devices.changed':
      return stay({ ...state, devices: frame.payload.devices });
    case 'windows.listed':
      return stay({ ...state, windows: frame.payload.windows });
    case 'source.error':
      return stay({ ...state, sourceErrors: { ...state.sourceErrors, [frame.payload.sourceId]: frame.payload } });
    case 'source.recovered': {
      if (!(frame.payload.sourceId in state.sourceErrors)) {
        return stay(state);
      }
      const { [frame.payload.sourceId]: _recovered, ...sourceErrors } = state.sourceErrors;
      return stay({ ...state, sourceErrors });
    }
    default:
      // Answers are correlated by the adapter.
      return stay(state);
  }
};

export const reduceBridgeConnection = (
  state: BridgeConnectionState,
  event: BridgeConnectionEvent,
): BridgeConnectionStep => {
  if (event.kind === 'stop') {
    return { state: { status: 'stopped' }, effects: [{ kind: 'cancel_probe' }, { kind: 'close_socket' }] };
  }
  if (state.status === 'stopped') {
    return event.kind === 'start'
      ? { state: { status: 'offline', attempt: 0 }, effects: [{ kind: 'probe', delayMs: 0 }] }
      : stay(state);
  }

  switch (event.kind) {
    case 'start':
      return stay(state);

    case 'probe_ok': {
      if (state.status !== 'offline' && state.status !== 'incompatible') {
        return stay(state);
      }
      const { health } = event;
      if (!isContractCompatible(health.contract)) {
        return goIncompatible(health.bridgeVersion, health.contract);
      }
      return { state: { status: 'connecting', health }, effects: [{ kind: 'open_socket' }] };
    }

    case 'probe_failed': {
      if (state.status === 'offline') {
        return goOffline(state.attempt + 1);
      }
      if (state.status === 'incompatible') {
        return goOffline(1);
      }
      return stay(state);
    }

    case 'frame':
      return onFrame(state, event.frame);

    case 'hello_acked':
      if (state.status !== 'handshaking') {
        return stay(state);
      }
      return stay({
        status: 'connected',
        hello: state.hello,
        session: null,
        rtmp: null,
        devices: [],
        stats: [],
        sourceErrors: {},
        windows: null,
        monitor: null,
        recording: null,
        benchmark: null,
        media: null,
        modules: null,
        plugins: null,
        hotkeys: null,
      });

    case 'hello_rejected': {
      if (state.status !== 'handshaking') {
        return stay(state);
      }
      if (event.code === 'contract_mismatch') {
        return goIncompatible(state.hello.bridgeVersion, state.hello.contract, [{ kind: 'close_socket' }]);
      }
      return goOffline(1, [{ kind: 'close_socket' }]);
    }

    case 'handshake_timeout':
      if (state.status !== 'connecting' && state.status !== 'handshaking') {
        return stay(state);
      }
      return goOffline(1, [{ kind: 'close_socket' }]);

    case 'socket_closed': {
      if (state.status === 'offline' || state.status === 'incompatible') {
        return stay(state);
      }
      const known = knownBridge(state);
      if (event.code === CLOSE_CONTRACT_MISMATCH && known) {
        return goIncompatible(known.bridgeVersion, known.contract);
      }
      return goOffline(1);
    }
  }
};

/**
 * Whether the Bridge-only settings can be shown: the handshake is done and Bridge reports a
 * loaded project (`session.state` `ready` or `running`).
 */
export const isBridgeSessionUsable = (state: BridgeConnectionState): boolean =>
  state.status === 'connected' && (state.session?.state === 'ready' || state.session?.state === 'running');
