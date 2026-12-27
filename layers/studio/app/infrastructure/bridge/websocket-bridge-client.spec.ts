import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BRIDGE_CONTRACT, type ServerFrame } from '../../models/bridge/contract.generated';
import {
  audioLevels,
  bridgeHello,
  devicesChanged,
  directorState,
  health,
  overlayVoiceEnded,
  rtmpState,
  screenPicked,
  sessionState,
} from '../../models/bridge/examples.generated';
import type { BridgeClient } from '../../ports/bridge-client';
import { type BridgeSocket, createWebSocketBridgeClient, healthUrl, socketUrl } from './websocket-bridge-client';

class FakeSocket implements BridgeSocket {
  sent: Record<string, unknown>[] = [];
  closedWith: number | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(readonly url: string) {}

  send(data: string) {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }

  close(code?: number) {
    this.closedWith = code ?? 1000;
  }

  /** Bridge side: send a frame to Studio. */
  push(frame: ServerFrame | Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }

  /** Bridge side: drop the connection. */
  drop(code = 1006) {
    this.onclose?.({ code });
  }

  last() {
    return this.sent.at(-1) as { type: string; id: string; payload: Record<string, unknown> };
  }
}

type Harness = {
  client: BridgeClient;
  sockets: FakeSocket[];
  fetch: ReturnType<typeof vi.fn>;
  bridgeUp: (body?: unknown) => void;
  bridgeDown: () => void;
  socket: () => FakeSocket;
};

const BASE = 'http://127.0.0.1:9473';

const createHarness = (): Harness => {
  const sockets: FakeSocket[] = [];
  let body: unknown = null;
  const fetch = vi.fn((url: string) => {
    expect(url).toBe(healthUrl(BASE));
    if (body === null) {
      return Promise.reject(new TypeError('Failed to fetch'));
    }
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
  });
  const client = createWebSocketBridgeClient({
    baseUrl: BASE,
    clientVersion: '0.1.0',
    fetch,
    createSocket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    random: () => 0.5,
  });
  return {
    client,
    sockets,
    fetch,
    bridgeUp: (next = health) => {
      body = next;
    },
    bridgeDown: () => {
      body = null;
    },
    socket: () => {
      const socket = sockets.at(-1);
      if (!socket) {
        throw new Error('no socket opened');
      }
      return socket;
    },
  };
};

const flush = () => vi.advanceTimersByTimeAsync(0);

/** Bridge side of a full handshake on the latest socket. */
const completeHandshake = async (harness: Harness) => {
  const socket = harness.socket();
  socket.push(bridgeHello);
  const hello = socket.last();
  expect(hello).toEqual({
    type: 'hello',
    id: hello.id,
    payload: { contract: BRIDGE_CONTRACT, client: { name: 'studio', version: '0.1.0' } },
  });
  socket.push({ type: 'ack', id: hello.id, payload: {} });
  await flush();
  socket.push(sessionState);
  socket.push(rtmpState);
  socket.push(devicesChanged);
};

describe('WebSocket Bridge client', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('builds the Bridge URLs', () => {
    expect(socketUrl(BASE)).toBe('ws://127.0.0.1:9473/ws');
    expect(socketUrl('https://bridge.local:9473')).toBe('wss://bridge.local:9473/ws');
    expect(healthUrl(BASE)).toBe('http://127.0.0.1:9473/health');
  });

  it('keeps probing with backoff while Bridge is down', async () => {
    const harness = createHarness();
    harness.client.start();
    await flush();
    expect(harness.client.getState()).toEqual({ status: 'offline', attempt: 1 });

    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(harness.fetch).toHaveBeenCalledTimes(4);
    expect(harness.client.getState()).toEqual({ status: 'offline', attempt: 4 });
    expect(harness.sockets).toHaveLength(0);
  });

  it('connects, runs the handshake and applies the snapshot', async () => {
    const harness = createHarness();
    const seen: string[] = [];
    harness.client.subscribe((state) => seen.push(state.status));
    harness.bridgeUp();
    harness.client.start();
    await flush();

    expect(harness.socket().url).toBe('ws://127.0.0.1:9473/ws');
    await completeHandshake(harness);

    expect(harness.client.getState()).toMatchObject({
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
      windows: null,
    });
    expect(seen).toEqual(['offline', 'connecting', 'handshaking', 'connected', 'connected', 'connected', 'connected']);
  });

  it('does not open a socket when health reports another major', async () => {
    const harness = createHarness();
    harness.bridgeUp({ ...health, bridgeVersion: '2.0.0', contract: { major: 2, minor: 0 } });
    harness.client.start();
    await flush();

    expect(harness.client.getState()).toEqual({
      status: 'incompatible',
      bridgeVersion: '2.0.0',
      contract: { major: 2, minor: 0 },
    });
    expect(harness.sockets).toHaveLength(0);

    harness.bridgeUp();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(harness.client.getState().status).toBe('connecting');
  });

  it('closes without hello when bridge.hello reports another major', async () => {
    const harness = createHarness();
    harness.bridgeUp();
    harness.client.start();
    await flush();
    const socket = harness.socket();
    socket.push({ ...bridgeHello, payload: { ...bridgeHello.payload, contract: { major: 2, minor: 0 } } });

    expect(socket.sent).toEqual([]);
    expect(socket.closedWith).toBe(1000);
    expect(harness.client.getState().status).toBe('incompatible');
  });

  it('treats close 4001 after hello as incompatible', async () => {
    const harness = createHarness();
    harness.bridgeUp();
    harness.client.start();
    await flush();
    const socket = harness.socket();
    socket.push(bridgeHello);
    socket.push({
      type: 'error',
      id: socket.last().id,
      payload: { code: 'contract_mismatch', message: 'major differs' },
    });
    await flush();
    expect(harness.client.getState().status).toBe('incompatible');

    const second = createHarness();
    second.bridgeUp();
    second.client.start();
    await flush();
    second.socket().push(bridgeHello);
    second.socket().drop(4001);
    expect(second.client.getState()).toMatchObject({ status: 'incompatible', bridgeVersion: '0.1.0' });
  });

  it('reconnects after the socket drops and receives a new snapshot', async () => {
    const harness = createHarness();
    harness.bridgeUp();
    harness.client.start();
    await flush();
    await completeHandshake(harness);

    harness.bridgeDown();
    harness.socket().drop();
    expect(harness.client.getState()).toEqual({ status: 'offline', attempt: 1 });

    await vi.advanceTimersByTimeAsync(1000);
    expect(harness.client.getState()).toEqual({ status: 'offline', attempt: 2 });

    harness.bridgeUp();
    await vi.advanceTimersByTimeAsync(2000);
    expect(harness.sockets).toHaveLength(2);
    await completeHandshake(harness);
    expect(harness.client.getState().status).toBe('connected');
  });

  it('hands audio levels to their own listeners after the handshake, not to the state', async () => {
    const harness = createHarness();
    const states = vi.fn();
    const levels = vi.fn();
    harness.client.subscribe(states);
    harness.client.subscribeAudioLevels(levels);
    harness.bridgeUp();
    harness.client.start();
    await flush();
    const socket = harness.socket();
    socket.push(bridgeHello);
    socket.push(audioLevels);
    expect(levels).not.toHaveBeenCalled();
    socket.push({ type: 'ack', id: socket.last().id, payload: {} });
    await flush();
    const calls = states.mock.calls.length;
    socket.push(audioLevels);
    socket.push(audioLevels);
    expect(levels).toHaveBeenCalledTimes(2);
    expect(levels).toHaveBeenCalledWith(audioLevels.payload);
    expect(states).toHaveBeenCalledTimes(calls);
  });

  it('stops delivering audio levels to a listener that unsubscribed', async () => {
    const harness = createHarness();
    const levels = vi.fn();
    const stop = harness.client.subscribeAudioLevels(levels);
    harness.bridgeUp();
    harness.client.start();
    await flush();
    await completeHandshake(harness);
    harness.socket().push(audioLevels);
    stop();
    harness.socket().push(audioLevels);
    expect(levels).toHaveBeenCalledTimes(1);
  });

  it('hands overlay.voice.ended to its own listeners, only while connected, not to the state', async () => {
    const harness = createHarness();
    const states = vi.fn();
    const ended = vi.fn();
    harness.client.subscribe(states);
    const stop = harness.client.subscribeVoiceEnded(ended);
    harness.bridgeUp();
    harness.client.start();
    await flush();
    const socket = harness.socket();
    socket.push(bridgeHello);
    socket.push(overlayVoiceEnded);
    expect(ended).not.toHaveBeenCalled();
    socket.push({ type: 'ack', id: socket.last().id, payload: {} });
    await flush();
    const calls = states.mock.calls.length;
    socket.push(overlayVoiceEnded);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(ended).toHaveBeenCalledWith(overlayVoiceEnded.payload);
    expect(states).toHaveBeenCalledTimes(calls);
    stop();
    socket.push(overlayVoiceEnded);
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('hands director.state to its own listeners, only while connected, not to the state', async () => {
    const harness = createHarness();
    const states = vi.fn();
    const director = vi.fn();
    harness.client.subscribe(states);
    const stop = harness.client.subscribeDirectorState(director);
    harness.bridgeUp();
    harness.client.start();
    await flush();
    const socket = harness.socket();
    socket.push(bridgeHello);
    socket.push(directorState);
    expect(director).not.toHaveBeenCalled();
    socket.push({ type: 'ack', id: socket.last().id, payload: {} });
    await flush();
    const calls = states.mock.calls.length;
    socket.push(directorState);
    expect(director).toHaveBeenCalledTimes(1);
    expect(director).toHaveBeenCalledWith(directorState.payload);
    expect(states).toHaveBeenCalledTimes(calls);
    stop();
    socket.push(directorState);
    expect(director).toHaveBeenCalledTimes(1);
  });

  it('gives up a handshake that does not finish', async () => {
    const harness = createHarness();
    harness.bridgeUp();
    harness.client.start();
    await flush();
    const socket = harness.socket();

    await vi.advanceTimersByTimeAsync(5000);
    expect(socket.closedWith).toBe(1000);
    expect(harness.client.getState()).toEqual({ status: 'offline', attempt: 1 });
  });

  it('resolves commands from ack, error, timeout and a lost socket', async () => {
    const harness = createHarness();
    expect(await harness.client.send('stream.start', {})).toEqual({
      ok: false,
      error: { kind: 'not-connected' },
    });

    harness.bridgeUp();
    harness.client.start();
    await flush();
    await completeHandshake(harness);
    const socket = harness.socket();

    const acked = harness.client.send('devices.list', {});
    expect(socket.last()).toMatchObject({ type: 'devices.list', payload: {} });
    socket.push({ type: 'ack', id: socket.last().id, payload: {} });
    expect(await acked).toEqual({ ok: true, value: undefined });

    const rejected = harness.client.send('stream.start', {});
    socket.push({
      type: 'error',
      id: socket.last().id,
      payload: { code: 'not_supported', message: 'stream.start is not implemented yet' },
    });
    expect(await rejected).toEqual({
      ok: false,
      error: { kind: 'rejected', code: 'not_supported', message: 'stream.start is not implemented yet' },
    });

    const timedOut = harness.client.send('stream.stop', {});
    await vi.advanceTimersByTimeAsync(5000);
    expect(await timedOut).toEqual({ ok: false, error: { kind: 'timeout' } });

    const lost = harness.client.send('stream.pause', {});
    socket.drop();
    expect(await lost).toEqual({ ok: false, error: { kind: 'not-connected' } });
  });

  it('uses a new id for every command', async () => {
    const harness = createHarness();
    harness.bridgeUp();
    harness.client.start();
    await flush();
    await completeHandshake(harness);
    void harness.client.send('stream.start', {});
    void harness.client.send('stream.stop', {});
    const ids = harness.socket().sent.map((frame) => frame.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('stops: closes the socket, cancels probes and drops a late health answer', async () => {
    const harness = createHarness();
    harness.bridgeUp();
    harness.client.start();
    await flush();
    await completeHandshake(harness);
    const socket = harness.socket();

    harness.client.stop();
    expect(socket.closedWith).toBe(1000);
    expect(harness.client.getState()).toEqual({ status: 'stopped' });

    await vi.advanceTimersByTimeAsync(60_000);
    expect(harness.fetch).toHaveBeenCalledTimes(1);

    const late = createHarness();
    late.bridgeUp();
    late.client.start();
    late.client.stop();
    await flush();
    expect(late.client.getState()).toEqual({ status: 'stopped' });
    expect(late.sockets).toHaveLength(0);
  });

  describe('screen.pick', () => {
    const connect = async () => {
      const harness = createHarness();
      harness.bridgeUp();
      harness.client.start();
      await flush();
      await completeHandshake(harness);
      return harness;
    };
    const answerTo = (commandId: string) => ({
      ...screenPicked,
      payload: { ...screenPicked.payload, commandId },
    });

    it('waits without a time limit for the answer to its own command', async () => {
      const harness = await connect();
      const result = harness.client.pickScreen('window');
      const sent = harness.socket().last();
      expect(sent).toMatchObject({ type: 'screen.pick', payload: { target: 'window' } });
      // Ids count from one in every tab, so this one is not a plain `c-N`.
      expect(sent.id).toMatch(/^pick-/);
      harness.socket().push({ type: 'ack', id: sent.id, payload: {} });
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      harness.socket().push(answerTo('c-2'));
      harness.socket().push(answerTo(sent.id));
      await expect(result).resolves.toEqual({ ok: true, value: answerTo(sent.id).payload });
    });

    it('ends the wait when the connection is lost', async () => {
      const harness = await connect();
      const result = harness.client.pickScreen('display');
      harness.socket().push({ type: 'ack', id: harness.socket().last().id, payload: {} });
      await flush();
      harness.socket().drop();
      await expect(result).resolves.toEqual({ ok: false, error: { kind: 'not-connected' } });
    });

    it('returns a refusal of the command', async () => {
      const harness = await connect();
      const result = harness.client.pickScreen('display');
      harness.socket().push({
        type: 'error',
        id: harness.socket().last().id,
        payload: { code: 'not_supported', message: 'no portal' },
      });
      await expect(result).resolves.toMatchObject({ ok: false, error: { kind: 'rejected', code: 'not_supported' } });
    });
  });
});
