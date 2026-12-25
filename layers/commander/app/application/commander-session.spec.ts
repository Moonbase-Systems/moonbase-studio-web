import {
  ControlKind,
  FADER_POSITION_MAX,
  Link,
  ModuleType,
  PowerState,
  PROTOCOL_VERSION,
  Role,
} from '@moonbase/commander-protocol';
import { VirtualCommander } from '@moonbase/commander-protocol/virtual';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createVirtualTransport } from '../infrastructure/virtual-transport';
import type { CommanderControlEvent, CommanderDevice } from '../models/commander-device.domain';
import {
  type CommanderTransport,
  CommanderTransportError,
  type CommanderWireHandlers,
} from '../ports/commander-transport';
import { type CommanderSession, createCommanderSession } from './commander-session';

const settle = () => vi.advanceTimersByTimeAsync(0);

const deviceOf = (session: CommanderSession): CommanderDevice => {
  const state = session.getState();
  if (state.status !== 'connected') {
    throw new Error(`not connected: ${state.status}`);
  }
  return state.device;
};

/** A device end written by hand, for what the virtual one never does. */
const handmade = (closed = vi.fn()) => {
  let handlers: CommanderWireHandlers | null = null;
  const device = new Link({ side: 'device', write: (frame) => handlers?.onBytes(frame) });
  const transport: CommanderTransport = {
    open: async (given) => {
      handlers = given;
      return { write: (frame) => device.receive(frame), close: async () => void closed() };
    },
  };
  const hello = (protocolVersion: number) =>
    device.send({
      case: 'hello',
      value: { role: Role.CORE, deviceUid: new Uint8Array(8), name: 'Old', fwVersion: 0x000100, protocolVersion },
    });
  return { transport, hello, closed, lose: () => handlers?.onLost() };
};

describe('commander session', () => {
  let session: CommanderSession;

  beforeEach(() => {
    vi.useFakeTimers();
    session = createCommanderSession();
  });

  afterEach(async () => {
    await session.disconnect();
    vi.useRealTimers();
  });

  it('shakes hands and learns the whole set', async () => {
    const virtual = new VirtualCommander();
    await session.connect(createVirtualTransport(virtual));
    await settle();

    expect(virtual.hostAccepted).toBe(true);
    const device = deviceOf(session);
    expect(device).toMatchObject({ name: 'Commander', firmware: '0.2.0', activeProfileId: 1, chainBroken: false });
    expect(device.modules.map(({ type }) => type)).toEqual([
      'core',
      'bay',
      'deck',
      'encoder-deck',
      'strip-master',
      ...Array<string>(4).fill('strip-channel'),
    ]);
    const [core, bay, deck] = device.modules;
    expect(core).toMatchObject({ edge: null, bay: null });
    expect(deck).toMatchObject({ edge: 'left', keys: 9, bay: { uid: bay?.uid, slot: 0 } });
    expect(device.power).toEqual({ state: 'full', watts: 36, neededWatts: null });
    expect(device.keyPage).toEqual({ page: 0, visible: true });
  });

  it('follows modules, power and pages', async () => {
    const virtual = new VirtualCommander();
    await session.connect(createVirtualTransport(virtual));
    await settle();
    const strip = virtual.inventory.findLast(({ type }) => type === ModuleType.STRIP_CHANNEL);
    if (!strip) {
      throw new Error('no strip');
    }

    virtual.detach(strip.uid);
    virtual.setPower(PowerState.PD_REQUIRED);
    await settle();
    expect(deviceOf(session).modules).toHaveLength(8);
    expect(deviceOf(session).power).toMatchObject({ state: 'pd-required', neededWatts: 45 });

    virtual.attach(strip);
    await settle();
    expect(deviceOf(session).modules).toHaveLength(9);
  });

  it('passes on what a hand does', async () => {
    const virtual = new VirtualCommander();
    const events: CommanderControlEvent[] = [];
    session.subscribeEvents((event) => events.push(event));
    await session.connect(createVirtualTransport(virtual));
    await settle();
    const uid = (type: ModuleType) => virtual.inventory.find((module) => module.type === type)?.uid ?? new Uint8Array();
    const key = { moduleUid: uid(ModuleType.DECK), kind: ControlKind.KEY, index: 4 };
    const encoder = { moduleUid: uid(ModuleType.ENCODER_DECK), kind: ControlKind.ENCODER, index: 1 };
    const fader = { moduleUid: uid(ModuleType.STRIP_MASTER), kind: ControlKind.FADER, index: 0 };

    virtual.pressKey(key);
    virtual.releaseKey(key);
    virtual.turn(encoder, -3);
    virtual.moveFader(fader, FADER_POSITION_MAX);
    virtual.releaseFader(fader);
    await settle();

    expect(events).toMatchObject([
      { type: 'key', control: { kind: 'key', index: 4 }, page: 0, phase: 'down' },
      { type: 'key', phase: 'up' },
      { type: 'encoder', control: { kind: 'encoder', index: 1 }, delta: -3, pressed: false },
      { type: 'fader', position: 1, touched: true },
      { type: 'fader', position: 1, touched: false },
    ]);
  });

  it('stays connected while the device answers the pings', async () => {
    await session.connect(createVirtualTransport(new VirtualCommander()));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(session.getState().status).toBe('connected');
  });

  it('notices a device that went silent', async () => {
    const virtual = new VirtualCommander();
    const transport = createVirtualTransport(virtual);
    let mute = false;
    await session.connect({
      open: (handlers) => transport.open({ ...handlers, onBytes: (chunk) => mute || handlers.onBytes(chunk) }),
    });
    await settle();
    mute = true;
    await vi.advanceTimersByTimeAsync(4000);
    expect(session.getState().status).toBe('connected');
    await vi.advanceTimersByTimeAsync(3000);
    expect(session.getState()).toEqual({ status: 'failed', reason: 'lost' });
  });

  it('refuses another protocol version and tells which one', async () => {
    const old = handmade();
    await session.connect(old.transport);
    old.hello(PROTOCOL_VERSION - 1);
    expect(session.getState()).toEqual({
      status: 'incompatible',
      name: 'Old',
      firmware: '0.1.0',
      protocol: PROTOCOL_VERSION - 1,
    });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(session.getState().status).toBe('incompatible');
  });

  it('gives up on a port where nobody says hello', async () => {
    const other = handmade();
    await session.connect(other.transport);
    expect(session.getState()).toEqual({ status: 'connecting' });
    await vi.advanceTimersByTimeAsync(4500);
    expect(session.getState()).toEqual({ status: 'failed', reason: 'no-answer' });
    expect(other.closed).toHaveBeenCalledOnce();
  });

  it('tells a cable that is out from a disconnect', async () => {
    const first = handmade();
    await session.connect(first.transport);
    first.hello(PROTOCOL_VERSION);
    first.lose();
    expect(session.getState()).toEqual({ status: 'failed', reason: 'lost' });

    const second = handmade();
    await session.connect(second.transport);
    second.hello(PROTOCOL_VERSION);
    await session.disconnect();
    second.lose();
    expect(session.getState()).toEqual({ status: 'idle' });
    expect(second.closed).toHaveBeenCalledOnce();
  });

  it('starts again after a new hello of a restarted device', async () => {
    const device = handmade();
    await session.connect(device.transport);
    device.hello(PROTOCOL_VERSION);
    device.hello(PROTOCOL_VERSION);
    expect(deviceOf(session).modules).toEqual([]);
  });

  it('keeps the reason of a port that did not open', async () => {
    await session.connect({ open: () => Promise.reject(new CommanderTransportError('port-busy')) });
    expect(session.getState()).toEqual({ status: 'failed', reason: 'port-busy' });
  });

  it('closes a port that opened after the disconnect', async () => {
    const closed = vi.fn();
    let opened: () => void = () => {};
    const connecting = session.connect({
      open: () =>
        new Promise((resolve) => {
          opened = () => resolve({ write: () => {}, close: async () => void closed() });
        }),
    });
    await session.disconnect();
    opened();
    await connecting;
    expect(closed).toHaveBeenCalledOnce();
    expect(session.getState()).toEqual({ status: 'idle' });
  });
});
