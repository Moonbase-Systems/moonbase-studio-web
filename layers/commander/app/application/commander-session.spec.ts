import {
  ControlKind,
  DemoContent,
  Edge,
  FADER_POSITION_MAX,
  Link,
  LockKind,
  type MessageBody,
  ModuleFault,
  ModuleState,
  ModuleType,
  OutputState,
  PowerState,
  PROTOCOL_VERSION,
  ResultCode,
  Role,
  type StartSound,
  TourTopic,
} from '@moonbase/commander-protocol';
import { VirtualCommander } from '@moonbase/commander-protocol/virtual';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createVirtualTransport } from '../infrastructure/virtual-transport';
import {
  type CommanderControlEvent,
  type CommanderDevice,
  controlKey,
  fadersToCalibrate,
  hasModuleToPlay,
  isClosed,
  needsAttention,
} from '../models/commander-device.domain';
import type { CommanderShown } from '../models/commander-live.domain';
import type { CommanderProfile } from '../models/commander-profile.domain';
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
const handmade = (closed = vi.fn(), demoAnswer = ResultCode.OK, calibrateAnswer = ResultCode.OK) => {
  const calibrated: Uint8Array[] = [];
  let handlers: CommanderWireHandlers | null = null;
  const device: Link = new Link({
    side: 'device',
    write: (frame) => handlers?.onBytes(frame),
    onMessage: ({ body }, seq) => {
      if (body.case === 'demoStart') {
        device.result(seq, demoAnswer);
      }
      if (body.case === 'faderCalibrate') {
        calibrated.push(body.value.control!.moduleUid);
        device.result(seq, calibrateAnswer);
      }
    },
  });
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
  return {
    transport,
    hello,
    closed,
    calibrated,
    send: (body: MessageBody) => device.send(body),
    lose: () => handlers?.onLost(),
  };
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
    expect(device.power).toEqual({ state: 'full', watts: 36, neededWatts: null, cutEdges: [] });
    expect(device.keyPages).toEqual({ [deck?.uid ?? '']: { page: 0, visible: true } });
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

  it('knows when the tutorial of the device runs', async () => {
    const virtual = new VirtualCommander();
    await session.connect(createVirtualTransport(virtual));
    await settle();
    expect(deviceOf(session).tour).toBeNull();

    virtual.demo.showTour(TourTopic.FADER, 5, 9);
    await settle();
    expect(deviceOf(session).tour).toEqual({ topic: 'device', step: 5, steps: 9 });
    session.subscribeProjects(() => {});
    virtual.demo.showTour(TourTopic.LIVE_OUTPUT, 8, 9);
    await settle();
    expect(deviceOf(session).tour).toEqual({ topic: 'live-output', step: 8, steps: 9 });

    expect((await session.stopTour()).ok).toBe(true);
    await settle();
    expect(deviceOf(session).tour).toBeNull();
  });

  it('starts a demo, follows what the controls show in it, and ends it', async () => {
    const virtual = new VirtualCommander();
    await session.connect(createVirtualTransport(virtual));
    await settle();
    expect(deviceOf(session).demo).toMatchObject({ content: null, shopCodeSet: false });
    const seen: ReadonlyMap<string, CommanderShown>[] = [];
    session.subscribeDemo((shown) => seen.push(shown));

    const started = session.startDemo({ content: 'show', sound: false, shopMode: false });
    await settle();
    expect(await started).toMatchObject({ ok: true });
    expect(deviceOf(session).demo).toMatchObject({ content: 'show', scene: 'breath', sound: false });
    await vi.advanceTimersByTimeAsync(300);
    const strip = deviceOf(session).modules.find(({ type }) => type === 'strip-master')!;
    const values = seen.map((shown) => shown.get(controlKey({ moduleUid: strip.uid, kind: 'fader', index: 0 }))?.value);
    expect(values.length).toBeGreaterThan(1);
    expect(new Set(values).size).toBe(values.length);

    const stopped = session.stopDemo();
    await settle();
    expect(await stopped).toMatchObject({ ok: true });
    expect(deviceOf(session).demo?.content).toBeNull();
  });

  it('refuses the shop mode without its exit code, and a project it does not have', async () => {
    const virtual = new VirtualCommander();
    await session.connect(createVirtualTransport(virtual));
    await settle();
    const locked = session.startDemo({ content: 'show', sound: true, shopMode: true });
    await settle();
    expect(await locked).toEqual({ ok: false, reason: 'not-allowed' });

    virtual.demo.start(DemoContent.SESSION, true);
    await settle();
    expect(deviceOf(session).demo?.content).toBeNull();
  });

  it('keeps the reason of a fault while the module and the edge have it', async () => {
    const { transport, hello, send } = handmade();
    await session.connect(transport);
    hello(PROTOCOL_VERSION);
    await settle();
    const strip = (id: number, state = ModuleState.READY) => ({
      uid: new Uint8Array(8).fill(id),
      type: ModuleType.STRIP_CHANNEL,
      state,
      edge: Edge.RIGHT,
      position: id,
    });
    send({ case: 'inventory', value: { modules: [strip(1), strip(2)] } });
    send({ case: 'moduleEvent', value: { module: strip(1), fault: ModuleFault.FADER_STALL } });
    send({ case: 'inventory', value: { modules: [strip(1), strip(2), strip(3)] } });
    await settle();
    expect(deviceOf(session).modules.map(({ position, fault }) => [position, fault])).toEqual([
      [1, 'fader-stall'],
      [2, null],
      [3, null],
    ]);
    expect(needsAttention(deviceOf(session))).toBe(true);
    send({ case: 'moduleEvent', value: { module: strip(1) } });
    await settle();
    expect(needsAttention(deviceOf(session))).toBe(false);

    const power = (left: boolean) => ({
      state: PowerState.FULL,
      contract: { millivolts: 12000, milliamps: 3000 },
      edges: [
        { edge: Edge.LEFT, enabled: left },
        { edge: Edge.RIGHT, enabled: true },
      ],
    });
    send({ case: 'moduleEvent', value: { fault: ModuleFault.EDGE_BUS_STUCK } });
    send({ case: 'powerStatus', value: power(false) });
    await settle();
    expect(deviceOf(session)).toMatchObject({ edgeFault: 'bus-stuck', power: { cutEdges: ['left'] } });
    expect(deviceOf(session).modules).toHaveLength(3);
    expect(needsAttention(deviceOf(session))).toBe(true);
    send({ case: 'powerStatus', value: power(true) });
    await settle();
    expect(deviceOf(session)).toMatchObject({ edgeFault: null, power: { cutEdges: [] } });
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

  it('reads the settings and writes only the changed ones', async () => {
    const virtual = new VirtualCommander();
    await session.connect(createVirtualTransport(virtual));
    await settle();
    expect(deviceOf(session).settings).toEqual({
      name: 'Commander',
      theme: 'dark',
      language: 'pl',
      brightnessPercent: 70,
      brightnessAuto: true,
      brightnessSensitivity: 50,
      keyCaptions: 'always',
      sounds: false,
      deckFullCharge: false,
      deckSleepMinutes: 10,
      deckIdle: 'dark',
      deckIdleMinutes: 2,
      deckShowsPercent: true,
      deckShowsTime: true,
      deckShowsSpeed: true,
      rawMeasurements: false,
      startStyle: 'default',
      deckStart: 'as-core',
      faderSweep: true,
      startSound: 'signal',
      reduceMotion: false,
      hints: true,
      demoContent: 'show',
      demoSound: true,
    });

    const written = session.changeSettings({ theme: 'host', name: 'Reżyserka' });
    await settle();
    expect(await written).toEqual({ ok: true, value: undefined });
    expect(deviceOf(session)).toMatchObject({
      name: 'Reżyserka',
      settings: { theme: 'host', brightnessPercent: 70, language: 'pl' },
    });

    const deck = session.changeSettings({ deckIdle: 'dim', deckIdleMinutes: 0, deckShowsTime: false });
    await settle();
    expect(await deck).toEqual({ ok: true, value: undefined });
    expect(deviceOf(session).settings).toMatchObject({
      deckIdle: 'dim',
      deckIdleMinutes: 0,
      deckShowsPercent: true,
      deckShowsTime: false,
    });

    const refused = session.changeSettings({ brightnessPercent: 101 });
    await settle();
    expect(await refused).toMatchObject({ ok: false });
    expect(deviceOf(session).settings?.brightnessPercent).toBe(70);
  });

  it('tells the lock of the device from the shop mode', async () => {
    const virtual = new VirtualCommander();
    await session.connect(createVirtualTransport(virtual));
    await settle();
    virtual.setLock(LockKind.PIN, 5, true);
    await settle();
    expect(isClosed(deviceOf(session))).toBe(true);
    const refused = session.changeSettings({ brightnessSensitivity: 80 });
    await settle();
    expect(await refused).toEqual({ ok: false, reason: 'device-locked' });

    virtual.setLock(LockKind.PIN, 5, false);
    await settle();
    expect(isClosed(deviceOf(session))).toBe(false);
    const written = session.changeSettings({ brightnessSensitivity: 80, keyCaptions: 'briefly' });
    await settle();
    expect(await written).toEqual({ ok: true, value: undefined });
    expect(deviceOf(session).settings).toMatchObject({ brightnessSensitivity: 80, keyCaptions: 'briefly' });
  });

  it('knows what the device can do, and offers an older one nothing new', async () => {
    await session.connect(createVirtualTransport(new VirtualCommander()));
    await settle();
    expect(deviceOf(session).features).toEqual([
      'reset-decks',
      'go-back',
      'tour-start',
      'lock-change',
      'demo-control',
      'lock-code',
    ]);
    await session.disconnect();
    await session.connect(createVirtualTransport(new VirtualCommander({ features: [] })));
    await settle();
    expect(deviceOf(session).features).toEqual([]);
  });

  it('leads a demo', async () => {
    await session.connect(createVirtualTransport(new VirtualCommander()));
    await settle();
    const run = async (work: ReturnType<CommanderSession['controlDemo']>) => {
      await settle();
      return work;
    };
    expect(await run(session.controlDemo({ next: true }))).toEqual({ ok: false, reason: 'not-allowed' });
    await run(session.startDemo({ content: 'show', sound: false, shopMode: false }));
    expect((await run(session.controlDemo({ scene: 'chase' }))).ok).toBe(true);
    expect(deviceOf(session).demo).toMatchObject({ content: 'show', scene: 'chase', faders: null });
    expect((await run(session.controlDemo({ play: true }))).ok).toBe(true);
    expect((await run(session.controlDemo({ faders: 'mirror' }))).ok).toBe(true);
    expect(deviceOf(session).demo).toMatchObject({ content: 'playground', faders: 'mirror' });
    await run(session.startDemo({ content: 'guide', sound: false, shopMode: false }));
    expect((await run(session.controlDemo({ next: true }))).ok).toBe(true);
    expect(deviceOf(session).demo).toMatchObject({ content: 'guide', step: 2 });
  });

  it('starts the tutorial of the device, and the program before', async () => {
    const virtual = new VirtualCommander();
    await session.connect(createVirtualTransport(virtual));
    await settle();
    const started = session.startTour(false);
    await settle();
    expect((await started).ok).toBe(true);
    expect(deviceOf(session).tour).toMatchObject({ step: 1, steps: 5 });

    const back = session.goBack();
    await settle();
    expect((await back).ok).toBe(true);
    virtual.previousFirmware = 0;
    const none = session.goBack();
    await settle();
    expect(await none).toEqual({ ok: false, reason: 'not-found' });
  });

  describe('with a lock on the device', () => {
    const settings = { settings: true, profiles: false, pairings: false };
    let virtual: VirtualCommander;
    let asked: boolean[];
    const onAsked = (open: boolean) => asked.push(open);

    beforeEach(async () => {
      virtual = new VirtualCommander();
      asked = [];
      await session.connect(createVirtualTransport(virtual));
      virtual.setLock(LockKind.PIN);
      await settle();
    });

    it('sends the command again after the right code', async () => {
      virtual.settings.brightnessPercent = 20;
      const reset = session.factoryReset(settings, onAsked);
      await settle();
      expect(asked).toEqual([true]);
      expect(virtual.settings.brightnessPercent).toBe(20);
      expect(await session.goBack()).toEqual({ ok: false, reason: 'busy' });
      virtual.answerCode(true);
      await settle();
      expect(await reset).toEqual({ ok: true, value: undefined });
      expect(asked.at(-1)).toBe(false);
      expect(virtual.settings.brightnessPercent).not.toBe(20);
    });

    it('gives the decks their time after the code', async () => {
      virtual.deckReset = { delayMs: 8000, listens: true };
      const reset = session.factoryReset({ ...settings, decks: true }, onAsked);
      await vi.advanceTimersByTimeAsync(20_000);
      virtual.answerCode(true);
      await vi.advanceTimersByTimeAsync(9000);
      expect(await reset).toEqual({ ok: true, value: undefined });
    });

    it('does nothing when the question is left on the device, or here', async () => {
      const back = session.goBack(onAsked);
      await settle();
      virtual.answerCode(false);
      await settle();
      expect(await back).toEqual({ ok: false, reason: 'no-code' });

      const again = session.goBack(onAsked);
      await settle();
      session.leaveCode();
      expect(await again).toEqual({ ok: false, reason: 'no-code' });
      expect(asked).toEqual([true, false, true, false]);
      virtual.answerCode(true);
      await settle();
      expect(virtual.code).toBe('may');
    });

    it('ends with the connection', async () => {
      const back = session.goBack(onAsked);
      await settle();
      await session.disconnect();
      expect(await back).toEqual({ ok: false, reason: 'no-connection' });
      expect(asked.at(-1)).toBe(false);
    });

    it('asks nothing of a device with an older program', async () => {
      await session.disconnect();
      virtual = new VirtualCommander({ features: [] });
      virtual.setLock(LockKind.PIN);
      await session.connect(createVirtualTransport(virtual));
      await settle();
      const reset = session.factoryReset(settings, onAsked);
      await settle();
      expect(await reset).toEqual({ ok: true, value: undefined });
      expect(asked).toEqual([]);
    });
  });

  it('waits for the decks in a reset, and says when only they are empty', async () => {
    const virtual = new VirtualCommander();
    await session.connect(createVirtualTransport(virtual));
    await settle();
    const scope = { settings: true, profiles: false, pairings: false, decks: true };
    const reset = async () => {
      const result = session.factoryReset(scope);
      await vi.advanceTimersByTimeAsync(9000);
      return result;
    };
    virtual.deckReset = { delayMs: 8000, listens: false };
    expect(await reset()).toEqual({ ok: false, reason: 'not-found' });
    virtual.deckReset = { delayMs: 8000, listens: true, erased: 0 };
    expect(await reset()).toEqual({ ok: false, reason: 'failed' });
    virtual.deckReset = { delayMs: 8000, listens: true };
    expect(await reset()).toEqual({ ok: true, value: undefined });

    const late = session.factoryReset(scope);
    session.tell({ case: 'sessionState', value: { stream: { state: OutputState.LIVE } } });
    await vi.advanceTimersByTimeAsync(9000);
    expect(await late).toEqual({ ok: false, reason: 'on-air', decksErased: 1 });
  });

  it('calibrates the faders that can move', async () => {
    const { transport, hello, send, calibrated } = handmade();
    void session.connect(transport);
    await settle();
    hello(PROTOCOL_VERSION);
    await settle();
    const strip = (id: number, edge: Edge, state = ModuleState.READY) => ({
      uid: new Uint8Array(8).fill(id),
      type: ModuleType.STRIP_CHANNEL,
      state,
      edge,
      position: id,
      faderCount: 1,
    });
    const power = (state: PowerState, left: boolean) => ({
      state,
      contract: { millivolts: 12000, milliamps: 3000 },
      edges: [
        { edge: Edge.LEFT, enabled: left },
        { edge: Edge.RIGHT, enabled: true },
      ],
    });
    const modules = [
      strip(1, Edge.LEFT),
      strip(2, Edge.RIGHT),
      strip(3, Edge.RIGHT, ModuleState.STARTING),
      strip(4, Edge.RIGHT, ModuleState.FAULT),
      { ...strip(5, Edge.RIGHT), type: ModuleType.DECK, faderCount: 0 },
    ];
    send({ case: 'inventory', value: { modules } });
    // A stalled fader may work again after a calibration.
    send({ case: 'moduleEvent', value: { module: modules[3], fault: ModuleFault.FADER_STALL } });
    send({ case: 'powerStatus', value: power(PowerState.LIMITED, false) });
    await settle();

    const done = session.calibrateFaders();
    await settle();
    expect(await done).toEqual({ ok: true, value: undefined });
    expect(calibrated.map(([id]) => id)).toEqual([2, 4]);

    send({ case: 'powerStatus', value: power(PowerState.PD_REQUIRED, true) });
    await settle();
    expect(fadersToCalibrate(deviceOf(session))).toEqual([]);
  });

  it('tells why the device does not calibrate', async () => {
    const { transport, hello, send } = handmade(vi.fn(), ResultCode.OK, ResultCode.ON_AIR);
    void session.connect(transport);
    await settle();
    hello(PROTOCOL_VERSION);
    const uid = new Uint8Array(8).fill(1);
    const module = { uid, type: ModuleType.STRIP_MASTER, state: ModuleState.READY, edge: Edge.RIGHT, faderCount: 1 };
    send({ case: 'inventory', value: { modules: [module] } });
    await settle();
    const done = session.calibrateFaders();
    await settle();
    expect(await done).toEqual({ ok: false, reason: 'on-air' });
  });

  it('writes the settings of the start and the demo', async () => {
    const virtual = new VirtualCommander();
    await session.connect(createVirtualTransport(virtual));
    await settle();
    const change = {
      startStyle: 'telemetry',
      deckStart: 'tests',
      faderSweep: false,
      startSound: 'orbit',
      reduceMotion: true,
      hints: false,
      demoContent: 'guide',
      demoSound: false,
    } as const;
    const written = session.changeSettings(change);
    await settle();
    expect(await written).toEqual({ ok: true, value: undefined });
    expect(deviceOf(session).settings).toMatchObject({ ...change, theme: 'dark', sounds: false });
  });

  it('knows which settings an older firmware does not have', async () => {
    const virtual = new VirtualCommander();
    virtual.settings.startStyle = undefined;
    virtual.settings.faderSweep = undefined;
    // A value of a newer protocol is not a choice this Studio can show.
    virtual.settings.startSound = 99 as StartSound;
    await session.connect(createVirtualTransport(virtual));
    await settle();
    expect(deviceOf(session).settings).toMatchObject({
      startStyle: null,
      faderSweep: null,
      startSound: null,
      deckStart: 'as-core',
    });
  });

  it('measures the link on request', async () => {
    await session.connect(createVirtualTransport(new VirtualCommander()));
    await settle();
    const [first, second] = [session.diagnose(), session.diagnose()];
    await settle();
    const result = await first;
    expect(result).toMatchObject({ ok: true, value: { crcErrors: 0 } });
    expect(result.ok && result.value.latencyMs).toBeGreaterThanOrEqual(0);
    expect(result.ok && result.value.modules).toHaveLength(8);
    expect(await second).toBe(result);

    const cut = session.diagnose();
    await session.disconnect();
    expect(await cut).toEqual({ ok: false, reason: 'no-connection' });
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
      uid: '0000000000000000',
      type: 'core',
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

  describe('profiles', () => {
    const read = async (id: number): Promise<CommanderProfile> => {
      const result = await session.readProfile(id);
      if (!result.ok) {
        throw new Error(result.reason);
      }
      return result.value;
    };

    it('reads, changes and writes a profile, and gets its new revision', async () => {
      const virtual = new VirtualCommander();
      await session.connect(createVirtualTransport(virtual));
      await settle();

      const factory = await read(1);
      expect(factory).toMatchObject({ id: 1, name: 'Fabryczny', revision: 1, keyPages: 1, layout: 'factory' });
      expect(factory.mappings[4]).toMatchObject({
        control: { kind: 'key', index: 4 },
        gesture: 'hold',
        action: { kind: 'recording-toggle', targetId: '' },
        holdMs: 1000,
        range: null,
      });

      const changed = { ...factory, name: 'Koncert', mappings: factory.mappings.slice(0, 2) };
      expect(await session.writeProfile(changed)).toEqual({ ok: true, value: 2 });
      await settle();
      expect(deviceOf(session).profiles).toEqual([{ id: 1, name: 'Koncert', revision: 2 }]);
      expect(await read(1)).toEqual({ ...changed, revision: 2 });
    });

    it('refuses to write over a change made since the read', async () => {
      await session.connect(createVirtualTransport(new VirtualCommander()));
      await settle();
      const factory = await read(1);
      await session.writeProfile(factory);
      expect(await session.writeProfile(factory)).toEqual({ ok: false, reason: 'conflict' });
    });

    it('adds, activates and deletes a profile', async () => {
      await session.connect(createVirtualTransport(new VirtualCommander()));
      await settle();
      const copy = { ...(await read(1)), id: 2, name: 'Kopia', revision: 0 };
      expect(await session.writeProfile(copy)).toEqual({ ok: true, value: 1 });
      expect(await session.activateProfile(2)).toEqual({ ok: true, value: undefined });
      await settle();
      expect(deviceOf(session).activeProfileId).toBe(2);
      expect(await session.deleteProfile(2)).toEqual({ ok: false, reason: 'not-allowed' });
      expect(await session.deleteProfile(1)).toEqual({ ok: true, value: undefined });
      expect(await session.readProfile(1)).toEqual({ ok: false, reason: 'not-found' });
    });

    it('refuses an identifier the device would cut', async () => {
      await session.connect(createVirtualTransport(new VirtualCommander()));
      await settle();
      const factory = await read(1);
      const mappings = factory.mappings.map((mapping) => ({
        ...mapping,
        action: { ...mapping.action, targetId: 'x'.repeat(41) },
      }));
      expect(await session.writeProfile({ ...factory, mappings })).toEqual({ ok: false, reason: 'too-long' });
    });

    it('answers a read that the lost link cuts', async () => {
      const { transport, hello, lose } = handmade();
      await session.connect(transport);
      hello(PROTOCOL_VERSION);
      const pending = session.readProfile(1);
      lose();
      expect(await pending).toEqual({ ok: false, reason: 'no-connection' });
      expect(await session.readProfile(1)).toEqual({ ok: false, reason: 'no-connection' });
    });
  });

  describe('a port that another tab is letting go', () => {
    const busyFor = (times: number): CommanderTransport => {
      const virtual = createVirtualTransport(new VirtualCommander());
      let left = times;
      return {
        open: async (handlers) => {
          if (left > 0) {
            left -= 1;
            throw new CommanderTransportError('port-busy');
          }
          return virtual.open(handlers);
        },
      };
    };

    it('is tried again after a take-over', async () => {
      const connecting = session.connect(busyFor(3), { waitForPort: true });
      await vi.advanceTimersByTimeAsync(1000);
      await connecting;
      await settle();
      expect(session.getState().status).toBe('connected');
    });

    it('is not tried again without one', async () => {
      await session.connect(busyFor(1));
      expect(session.getState()).toEqual({ status: 'failed', reason: 'port-busy' });
    });
  });

  it('answers a request for a project, and lends a profile that the device drops with it', async () => {
    const device = new VirtualCommander();
    const requests: unknown[] = [];
    session.subscribeProjects((request) => requests.push(request));
    await session.connect(createVirtualTransport(device));
    await settle();
    const profile: CommanderProfile = {
      id: 7,
      name: 'Lent',
      revision: 3,
      color: 0,
      keyPages: 1,
      mappings: [],
      faces: [],
      layout: 'factory',
      widgets: [],
    };
    expect(await session.lendProfile(profile)).toEqual({ ok: false, reason: 'not-allowed' });

    expect((await session.startDemo({ content: 'session', sound: false, shopMode: false })).ok).toBe(true);
    await settle();
    expect(requests).toEqual([{ kind: 'demo', open: true }]);
    session.tellProject('demo', 'ready');
    expect((await session.lendProfile(profile)).ok).toBe(true);
    expect(deviceOf(session).profiles.map(({ name }) => name)).not.toContain('Lent');

    session.tellProject('demo', 'refused');
    await settle();
    expect(deviceOf(session).demo?.content).toBeNull();
    expect((await session.lendProfile(profile)).ok).toBe(false);
  });

  it('says that the device is locked, not in shop mode, when it refuses a trusted app', async () => {
    const { transport, hello, send } = handmade(vi.fn(), ResultCode.LOCKED);
    await session.connect(transport);
    hello(PROTOCOL_VERSION);
    send({ case: 'lockState', value: { kind: LockKind.PIN, locked: true, trusted: true } });
    await settle();
    expect(isClosed(deviceOf(session))).toBe(false);
    const start = () => session.startDemo({ content: 'guide', sound: false, shopMode: false });
    expect(await start()).toEqual({ ok: false, reason: 'device-locked' });
    send({ case: 'demoState', value: { shopMode: true } });
    await settle();
    expect(await start()).toEqual({ ok: false, reason: 'locked' });
  });

  it('needs a module other than the bay for the show', () => {
    const modules = (...types: string[]) => ({ modules: types.map((type) => ({ type })) }) as CommanderDevice;
    expect(hasModuleToPlay(modules('core'))).toBe(false);
    expect(hasModuleToPlay(modules('core', 'bay'))).toBe(false);
    expect(hasModuleToPlay(modules('core', 'bay', 'deck'))).toBe(true);
  });
});
