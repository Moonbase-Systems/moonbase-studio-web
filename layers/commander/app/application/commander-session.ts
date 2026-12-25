import { type CommanderMessage, Link, ModuleState, PROTOCOL_VERSION } from '@moonbase/commander-protocol';

import type { CommanderConnectionState, CommanderFailure } from '../models/commander-connection.domain';
import type { CommanderControlEvent, CommanderDevice } from '../models/commander-device.domain';
import { type CommanderTransport, CommanderTransportError, type CommanderWire } from '../ports/commander-transport';
import { firmwareText, toControlEvent, toModule, toPower, uidText } from './commander-messages';

/** The device repeats `Hello` every second, so three of them can be lost. */
const HELLO_TIMEOUT_MS = 4000;
/** The device gives a host up after 5 s without a frame. */
const PING_MS = 2000;
const SILENCE_MS = 5000;

export type CommanderSession = {
  getState(): CommanderConnectionState;
  subscribe(listener: (state: CommanderConnectionState) => void): () => void;
  /** Events of the controls bypass the state: a fader sends tens of them a second. */
  subscribeEvents(listener: (event: CommanderControlEvent) => void): () => void;
  /** Opens the way and waits for the device. The outcome is in the state. A call while open does nothing. */
  connect(transport: CommanderTransport): Promise<void>;
  disconnect(): Promise<void>;
};

type Open = { link: Link; wire: CommanderWire | null; heardAt: number; timers: ReturnType<typeof setInterval>[] };

/** The host end of one Commander: the handshake, the watch over the link and what the device says of itself. */
export const createCommanderSession = (): CommanderSession => {
  let state: CommanderConnectionState = { status: 'idle' };
  let open: Open | null = null;
  const listeners = new Set<(state: CommanderConnectionState) => void>();
  const eventListeners = new Set<(event: CommanderControlEvent) => void>();

  const setState = (next: CommanderConnectionState) => {
    state = next;
    for (const listener of listeners) {
      listener(next);
    }
  };

  const patchDevice = (change: Partial<CommanderDevice>) => {
    if (state.status === 'connected') {
      setState({ status: 'connected', device: { ...state.device, ...change } });
    }
  };

  /** Ends `session` and says why. Only the first reason counts. */
  const close = async (session: Open, next: CommanderConnectionState) => {
    if (open !== session) {
      return;
    }
    open = null;
    session.timers.forEach(clearInterval);
    session.link.close();
    setState(next);
    await session.wire?.close();
  };

  const fail = (session: Open, reason: CommanderFailure) => close(session, { status: 'failed', reason });

  const receive = (session: Open, message: CommanderMessage) => {
    const { body } = message;
    if (body.case === 'hello') {
      const { deviceUid, name, fwVersion, protocolVersion } = body.value;
      const accepted = protocolVersion === PROTOCOL_VERSION;
      // The state first: the answers to HelloAck belong to the device that is in it.
      setState(
        accepted
          ? {
              status: 'connected',
              device: {
                uid: uidText(deviceUid),
                name,
                firmware: firmwareText(fwVersion),
                modules: [],
                chainBroken: false,
                profiles: [],
                activeProfileId: null,
                power: null,
                keyPage: { page: 0, visible: false },
              },
            }
          : { status: 'incompatible', name, firmware: firmwareText(fwVersion), protocol: protocolVersion },
      );
      session.link.send({
        case: 'helloAck',
        value: { protocolVersion: PROTOCOL_VERSION, accepted, unixTimeMs: BigInt(Date.now()) },
      });
      return;
    }
    if (state.status !== 'connected') {
      return;
    }
    const event = toControlEvent(message);
    if (event) {
      for (const listener of eventListeners) {
        listener(event);
      }
      return;
    }
    switch (body.case) {
      case 'inventory':
        patchDevice({ modules: body.value.modules.map(toModule), chainBroken: body.value.chainBroken });
        break;
      case 'moduleEvent': {
        const { module } = body.value;
        if (module) {
          const changed = toModule(module);
          const others = state.device.modules.filter(({ uid }) => uid !== changed.uid);
          patchDevice({ modules: module.state === ModuleState.DETACHED ? others : [...others, changed] });
        }
        break;
      }
      case 'profileList':
        patchDevice({
          profiles: body.value.profiles.map(({ id, name, revision }) => ({ id, name, revision })),
          activeProfileId: body.value.activeId || null,
        });
        break;
      case 'powerStatus':
        patchDevice({ power: toPower(body.value) });
        break;
      case 'keyPage':
        patchDevice({ keyPage: { page: body.value.page, visible: body.value.visible } });
        break;
    }
  };

  const connect = async (transport: CommanderTransport) => {
    if (open) {
      return;
    }
    const session: Open = {
      link: new Link({
        side: 'host',
        write: (frame) => session.wire?.write(frame),
        onMessage: (message) => receive(session, message),
      }),
      wire: null,
      heardAt: Date.now(),
      timers: [],
    };
    open = session;
    setState({ status: 'connecting' });

    let wire: CommanderWire;
    try {
      wire = await transport.open({
        onBytes: (chunk) => session.link.receive(chunk),
        onLost: () => void fail(session, 'lost'),
      });
    } catch (error) {
      await fail(session, error instanceof CommanderTransportError ? error.reason : 'failed');
      return;
    }
    if (open !== session) {
      // Disconnected, or lost, while the port was opening.
      await wire.close();
      return;
    }
    session.wire = wire;

    const openedAt = Date.now();
    let frames = 0;
    let number = 0;
    session.timers.push(
      setInterval(() => {
        const now = Date.now();
        if (session.link.framesIn !== frames) {
          frames = session.link.framesIn;
          session.heardAt = now;
        }
        if (state.status === 'connecting') {
          if (now - openedAt >= HELLO_TIMEOUT_MS) {
            void fail(session, 'no-answer');
          }
        } else if (now - session.heardAt >= SILENCE_MS) {
          void fail(session, 'lost');
        }
      }, 500),
      setInterval(() => {
        // An incompatible device stays on the line too: the update goes over this link.
        if (state.status === 'connected' || state.status === 'incompatible') {
          number += 1;
          session.link.send({ case: 'ping', value: { number } });
        }
      }, PING_MS),
    );
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    subscribeEvents: (listener) => {
      eventListeners.add(listener);
      return () => eventListeners.delete(listener);
    },
    connect,
    disconnect: async () => {
      if (open) {
        await close(open, { status: 'idle' });
      } else {
        setState({ status: 'idle' });
      }
    },
  };
};
