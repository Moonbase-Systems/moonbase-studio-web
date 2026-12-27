import {
  type BridgeConnectionEffect,
  type BridgeConnectionEvent,
  type BridgeConnectionState,
  createBridgeConnectionState,
  reduceBridgeConnection,
} from '../../application/bridge-connection';
import {
  type AudioLevels,
  BRIDGE_CONTRACT,
  type ClientFrame,
  type DirectorStatePayload,
  type ErrorPayload,
  type OverlayVoiceEnded,
  type ScreenPickedPayload,
} from '../../models/bridge/contract.generated';
import type { BridgeClient, BridgeCommandError } from '../../ports/bridge-client';
import { portErr, portOk, type PortResult } from '../../ports/result';
import { parseHealthResponse, parseServerFrame } from './server-frame';

/** The part of `WebSocket` the client uses. Tests pass a fake. */
export type BridgeSocket = {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onerror: (() => void) | null;
};

export type BridgeTimers = {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
};

export type WebSocketBridgeClientOptions = {
  /** Base URL of the Bridge HTTP server, for example `http://127.0.0.1:9473`. */
  baseUrl: string;
  /** Studio version sent in `hello`. */
  clientVersion: string;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  createSocket?: (url: string) => BridgeSocket;
  timers?: BridgeTimers;
  /** Source of the ±20% jitter on probe delays. */
  random?: () => number;
  probeTimeoutMs?: number;
  handshakeTimeoutMs?: number;
  commandTimeoutMs?: number;
  log?: (message: string, detail?: unknown) => void;
};

type Answer = { kind: 'ack' } | { kind: 'error'; payload: ErrorPayload } | { kind: 'lost' } | { kind: 'timeout' };

type Pending = {
  timer: unknown;
  resolve(answer: Answer): void;
};

const browserTimers: BridgeTimers = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>),
};

export const socketUrl = (baseUrl: string): string => {
  const url = new URL('/ws', baseUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
};

export const healthUrl = (baseUrl: string): string => new URL('/health', baseUrl).toString();

const commandError = (answer: Exclude<Answer, { kind: 'ack' }>): BridgeCommandError => {
  switch (answer.kind) {
    case 'error':
      return {
        kind: 'rejected',
        code: answer.payload.code,
        message: answer.payload.message,
        ...(answer.payload.details ? { details: answer.payload.details } : {}),
      };
    case 'timeout':
      return { kind: 'timeout' };
    case 'lost':
      return { kind: 'not-connected' };
  }
};

export const createWebSocketBridgeClient = (options: WebSocketBridgeClientOptions): BridgeClient => {
  const fetchHealth = options.fetch ?? ((url, init) => globalThis.fetch(url, init));
  const createSocket = options.createSocket ?? ((url) => new WebSocket(url) as unknown as BridgeSocket);
  const timers = options.timers ?? browserTimers;
  const random = options.random ?? Math.random;
  const probeTimeoutMs = options.probeTimeoutMs ?? 2000;
  const handshakeTimeoutMs = options.handshakeTimeoutMs ?? 5000;
  const commandTimeoutMs = options.commandTimeoutMs ?? 5000;
  const log = options.log ?? (() => undefined);

  let state: BridgeConnectionState = createBridgeConnectionState();
  const listeners = new Set<(next: BridgeConnectionState) => void>();
  const levelListeners = new Set<(levels: AudioLevels) => void>();
  const voiceEndedListeners = new Set<(ended: OverlayVoiceEnded) => void>();
  const directorListeners = new Set<(director: DirectorStatePayload) => void>();
  const pending = new Map<string, Pending>();
  /** `screen.pick` commands waiting for `screen.picked`, by command id. `null`: the connection was lost. */
  const picks = new Map<string, (payload: ScreenPickedPayload | null) => void>();
  let socket: BridgeSocket | null = null;
  let probeTimer: unknown = null;
  let handshakeTimer: unknown = null;
  /** Bumped on every probe and every stop, so a late `/health` answer is dropped. */
  let probeGeneration = 0;
  let nextId = 0;

  const settleAll = (answer: Answer) => {
    for (const [id, entry] of pending) {
      timers.clearTimeout(entry.timer);
      pending.delete(id);
      entry.resolve(answer);
    }
    for (const resolve of picks.values()) {
      resolve(null);
    }
    picks.clear();
  };

  const clearHandshakeTimer = () => {
    if (handshakeTimer !== null) {
      timers.clearTimeout(handshakeTimer);
      handshakeTimer = null;
    }
  };

  const cancelProbe = () => {
    probeGeneration += 1;
    if (probeTimer !== null) {
      timers.clearTimeout(probeTimer);
      probeTimer = null;
    }
  };

  const nextCommandId = () => {
    nextId += 1;
    return `c-${nextId}`;
  };

  const request = (frame: (id: string) => ClientFrame, id = nextCommandId()): Promise<Answer> => {
    const current = socket;
    if (!current) {
      return Promise.resolve({ kind: 'lost' });
    }
    return new Promise<Answer>((resolve) => {
      const timer = timers.setTimeout(() => {
        pending.delete(id);
        resolve({ kind: 'timeout' });
      }, commandTimeoutMs);
      pending.set(id, { timer, resolve });
      current.send(JSON.stringify(frame(id)));
    });
  };

  const dispatch = (event: BridgeConnectionEvent) => {
    const step = reduceBridgeConnection(state, event);
    const changed = step.state !== state;
    state = step.state;
    if (state.status === 'connected') {
      clearHandshakeTimer();
    }
    for (const effect of step.effects) {
      perform(effect);
    }
    if (changed) {
      for (const listener of listeners) {
        listener(state);
      }
    }
  };

  const probe = async () => {
    probeTimer = null;
    probeGeneration += 1;
    const generation = probeGeneration;
    const controller = new AbortController();
    const abort = timers.setTimeout(() => controller.abort(), probeTimeoutMs);
    let health = null;
    try {
      const response = await fetchHealth(healthUrl(options.baseUrl), {
        cache: 'no-store',
        signal: controller.signal,
      });
      health = response.ok ? parseHealthResponse(await response.json()) : null;
    } catch {
      health = null;
    } finally {
      timers.clearTimeout(abort);
    }
    if (generation !== probeGeneration) {
      return;
    }
    dispatch(health ? { kind: 'probe_ok', health } : { kind: 'probe_failed' });
  };

  const detach = (target: BridgeSocket) => {
    target.onopen = null;
    target.onmessage = null;
    target.onclose = null;
    target.onerror = null;
  };

  const closeSocket = () => {
    clearHandshakeTimer();
    const current = socket;
    socket = null;
    settleAll({ kind: 'lost' });
    if (current) {
      detach(current);
      try {
        current.close(1000, 'studio');
      } catch {
        // Closing a socket that never opened can throw in some browsers.
      }
    }
  };

  const onText = (text: string) => {
    const frame = parseServerFrame(text);
    if (!frame) {
      log('bridge sent a frame Studio cannot read', text.slice(0, 200));
      return;
    }
    if (frame.type === 'ack' || frame.type === 'error') {
      const entry = frame.id ? pending.get(frame.id) : undefined;
      if (!entry) {
        if (frame.type === 'error') {
          log('bridge error', frame.payload);
        }
        return;
      }
      pending.delete(frame.id as string);
      timers.clearTimeout(entry.timer);
      entry.resolve(frame.type === 'ack' ? { kind: 'ack' } : { kind: 'error', payload: frame.payload });
      return;
    }
    if (frame.type === 'screen.picked') {
      // Sent to every connection: only the tab that asked has this id.
      picks.get(frame.payload.commandId)?.(frame.payload);
      picks.delete(frame.payload.commandId);
      return;
    }
    if (frame.type === 'audio.levels') {
      // Not a state change: nothing is dispatched, so the 15 Hz stream wakes no subscriber of the state.
      if (state.status === 'connected') {
        for (const listener of levelListeners) {
          listener(frame.payload);
        }
      }
      return;
    }
    if (frame.type === 'overlay.voice.ended') {
      // An event for the overlay port, not a state: it must not wake the subscribers of the state.
      if (state.status === 'connected') {
        for (const listener of voiceEndedListeners) {
          listener(frame.payload);
        }
      }
      return;
    }
    if (frame.type === 'director.state') {
      // Up to 5 a second and not a connection state: it must not wake the subscribers of the state.
      if (state.status === 'connected') {
        for (const listener of directorListeners) {
          listener(frame.payload);
        }
      }
      return;
    }
    dispatch({ kind: 'frame', frame });
  };

  const openSocket = () => {
    closeSocket();
    let created: BridgeSocket;
    try {
      created = createSocket(socketUrl(options.baseUrl));
    } catch (error) {
      log('cannot open the Bridge socket', error);
      dispatch({ kind: 'socket_closed', code: 1006 });
      return;
    }
    socket = created;
    created.onmessage = (event) => {
      if (typeof event.data === 'string') {
        onText(event.data);
      }
    };
    created.onclose = (event) => {
      if (socket !== created) {
        return;
      }
      detach(created);
      socket = null;
      clearHandshakeTimer();
      settleAll({ kind: 'lost' });
      dispatch({ kind: 'socket_closed', code: event.code });
    };
    handshakeTimer = timers.setTimeout(() => {
      handshakeTimer = null;
      dispatch({ kind: 'handshake_timeout' });
    }, handshakeTimeoutMs);
  };

  const sendHello = () => {
    void request((id) => ({
      type: 'hello',
      id,
      payload: { contract: BRIDGE_CONTRACT, client: { name: 'studio', version: options.clientVersion } },
    })).then((answer) => {
      if (answer.kind === 'ack') {
        dispatch({ kind: 'hello_acked' });
      } else if (answer.kind === 'error') {
        dispatch({ kind: 'hello_rejected', code: answer.payload.code });
      } else if (answer.kind === 'timeout') {
        dispatch({ kind: 'hello_rejected', code: 'timeout' });
      }
      // `lost`: the close handler already moved the state.
    });
  };

  function perform(effect: BridgeConnectionEffect) {
    switch (effect.kind) {
      case 'probe': {
        cancelProbe();
        if (effect.delayMs <= 0) {
          void probe();
          return;
        }
        const jittered = Math.round(effect.delayMs * (0.8 + random() * 0.4));
        probeTimer = timers.setTimeout(() => void probe(), jittered);
        return;
      }
      case 'cancel_probe':
        cancelProbe();
        return;
      case 'open_socket':
        openSocket();
        return;
      case 'send_hello':
        sendHello();
        return;
      case 'close_socket':
        closeSocket();
        return;
    }
  }

  return {
    start() {
      dispatch({ kind: 'start' });
    },
    stop() {
      dispatch({ kind: 'stop' });
    },
    getState() {
      return state;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    subscribeAudioLevels(listener) {
      levelListeners.add(listener);
      return () => {
        levelListeners.delete(listener);
      };
    },
    subscribeVoiceEnded(listener) {
      voiceEndedListeners.add(listener);
      return () => {
        voiceEndedListeners.delete(listener);
      };
    },
    subscribeDirectorState(listener) {
      directorListeners.add(listener);
      return () => {
        directorListeners.delete(listener);
      };
    },
    async pickScreen(target) {
      if (state.status !== 'connected' || !socket) {
        return portErr({ kind: 'not-connected' });
      }
      // Every tab counts its commands from one, and `screen.picked` reaches them all.
      const id = `pick-${Date.now().toString(36)}-${Math.floor(random() * 1e9).toString(36)}-${nextCommandId()}`;
      const picked = new Promise<ScreenPickedPayload | null>((resolve) => picks.set(id, resolve));
      const answer = await request(() => ({ type: 'screen.pick', id, payload: { target } }), id);
      if (answer.kind !== 'ack') {
        picks.delete(id);
        return portErr(commandError(answer));
      }
      const payload = await picked;
      return payload ? portOk(payload) : portErr({ kind: 'not-connected' });
    },
    async send(type, payload): Promise<PortResult<void, BridgeCommandError>> {
      if (state.status !== 'connected' || !socket) {
        return portErr({ kind: 'not-connected' });
      }
      const answer = await request((id) => ({ type, id, payload }) as ClientFrame);
      return answer.kind === 'ack' ? portOk(undefined) : portErr(commandError(answer));
    },
  };
};
