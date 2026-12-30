import {
  type CommanderMessage,
  FileFormat,
  fitText,
  LIMITS,
  Link,
  LinkError,
  type MessageBody,
  ModuleState,
  PROTOCOL_VERSION,
  RequestKind,
  ResultCode,
  Role,
  TourTopic,
  type TransferContent,
  updateTransfer,
} from '@moonbase/commander-protocol';

import type { CommanderConnectionState, CommanderFailure } from '../models/commander-connection.domain';
import type {
  CommanderControlEvent,
  CommanderDevice,
  CommanderDiagnostics,
  CommanderSettingsChange,
} from '../models/commander-device.domain';
import type { CommanderKeyFile, CommanderPicture } from '../models/commander-picture.domain';
import type { CommanderProfile, CommanderRefusal, CommanderResult } from '../models/commander-profile.domain';
import type { CommanderFirmware, CommanderUpdateStatus } from '../models/commander-update.domain';
import { type CommanderTransport, CommanderTransportError, type CommanderWire } from '../ports/commander-transport';
import {
  firmwareText,
  fromFirmware,
  fromSettings,
  toControlEvent,
  toDiagnostics,
  toEdgeFault,
  toKeyFile,
  toLog,
  toModule,
  toModuleVersion,
  toPower,
  toSettings,
  toUpdateStatus,
  uidText,
} from './commander-messages';
import { decodeProfile, encodeProfile, profileFits, uidBytes } from './commander-profile-messages';

/** The device repeats `Hello` every second, so three of them can be lost. */
const HELLO_TIMEOUT_MS = 4000;
/** The device gives a host up after 5 s without a frame. */
const PING_MS = 2000;
const SILENCE_MS = 5000;
/** A tab that has just lost the Commander needs a moment to let the port go. */
const BUSY_RETRY_MS = 150;
const BUSY_RETRIES = 10;
const READ_TIMEOUT_MS = 5000;
const IDENTIFY_MS = 3000;

const REFUSALS: Partial<Record<ResultCode, CommanderRefusal>> = {
  [ResultCode.CONFLICT]: 'conflict',
  [ResultCode.NO_SPACE]: 'no-space',
  [ResultCode.NOT_FOUND]: 'not-found',
  [ResultCode.NOT_ALLOWED]: 'not-allowed',
  [ResultCode.BAD_LENGTH]: 'too-long',
  [ResultCode.ON_AIR]: 'on-air',
  [ResultCode.BUSY]: 'busy',
  [ResultCode.TOO_OLD]: 'too-old',
  [ResultCode.LOCKED]: 'locked',
};

const refusal = (error: unknown): CommanderRefusal => {
  if (!(error instanceof LinkError)) {
    return 'failed';
  }
  return error.reason === 'refused' ? (REFUSALS[error.code] ?? 'failed') : 'no-connection';
};

export type CommanderSession = {
  getState(): CommanderConnectionState;
  subscribe(listener: (state: CommanderConnectionState) => void): () => void;
  /** Events of the controls bypass the state: a fader sends tens of them a second. */
  subscribeEvents(listener: (event: CommanderControlEvent) => void): () => void;
  /** Opens the way and waits for the device. The outcome is in the state. A call while open does nothing. */
  connect(transport: CommanderTransport, options?: { waitForPort?: boolean }): Promise<void>;
  disconnect(): Promise<void>;
  readProfile(id: number): Promise<CommanderResult<CommanderProfile>>;
  /** Writes over the revision the profile was read with. The value is the new revision. */
  writeProfile(
    profile: CommanderProfile,
    onProgress?: (done: number, total: number) => void,
  ): Promise<CommanderResult<number>>;
  activateProfile(id: number): Promise<CommanderResult>;
  deleteProfile(id: number): Promise<CommanderResult>;
  /** Puts a picture in the memory of the deck. */
  sendPicture(picture: CommanderPicture, onProgress?: (done: number, total: number) => void): Promise<CommanderResult>;
  deletePicture(id: string): Promise<CommanderResult>;
  /** One picture of a camera, for the keys that show it. A picture with a lower number is thrown away. */
  sendStill(sourceId: string, number: number, jpeg: Uint8Array): Promise<CommanderResult>;
  /** Writes the settings that are in `change`. The device answers with all of them, into the state. */
  changeSettings(change: CommanderSettingsChange): Promise<CommanderResult>;
  /** Measures the link now. A second call while one runs gets the same answer. */
  diagnose(): Promise<CommanderResult<CommanderDiagnostics>>;
  /**
   * Puts a firmware on the device. It is not installed yet. Also works with a device of another version of the protocol,
   * because an update is the way out of that.
   */
  sendFirmware(
    firmware: CommanderFirmware,
    onProgress?: (done: number, total: number) => void,
  ): Promise<CommanderResult>;
  /** Puts a module in the queue of the update. The firmware must be on the device. */
  installFirmware(moduleUid: string, firmware: CommanderFirmware): Promise<CommanderResult>;
  /** What the device says about its update, also again after it has restarted. */
  subscribeUpdates(listener: (status: CommanderUpdateStatus) => void): () => void;
  /** Asks for the versions, the log and the cell again. The answers go into the state. An older firmware stays silent. */
  refreshVersions(): void;
  /** Makes the module blink. */
  identify(moduleUid: string): Promise<CommanderResult>;
  /** A message without an answer: state, levels. Dropped without a connection. */
  tell(body: MessageBody): void;
};

type Open = {
  link: Link;
  wire: CommanderWire | null;
  /** Frames from before the wire was there: a device can say hello while the port still opens. */
  early: Uint8Array[];
  heardAt: number;
  timers: ReturnType<typeof setInterval>[];
  /** Profiles asked for, by id. */
  reads: Map<number, (result: CommanderResult<CommanderProfile>) => void>;
  /** The list of pictures comes in parts. */
  files: CommanderKeyFile[];
  askedForFiles: boolean;
  /** Number of the last ping. */
  pings: number;
  diagnosis: Diagnosis | null;
};

type Diagnosis = {
  ping: number;
  sentAt: number;
  latencyMs: number | null;
  answer: (result: CommanderResult<CommanderDiagnostics>) => void;
  result: Promise<CommanderResult<CommanderDiagnostics>>;
};

/** The host end of one Commander: the handshake, the watch over the link and what the device says of itself. */
export const createCommanderSession = (): CommanderSession => {
  let state: CommanderConnectionState = { status: 'idle' };
  let open: Open | null = null;
  const listeners = new Set<(state: CommanderConnectionState) => void>();
  const eventListeners = new Set<(event: CommanderControlEvent) => void>();
  const updateListeners = new Set<(status: CommanderUpdateStatus) => void>();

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

  /** One code of the device stands for the shop mode and for its lock. */
  const named = (reason: CommanderRefusal): CommanderRefusal =>
    reason === 'locked' && state.status === 'connected' && state.device.locked ? 'device-locked' : reason;
  const refusalOf = (error: unknown) => named(refusal(error));

  /** Ends `session` and says why. Only the first reason counts. */
  const close = async (session: Open, next: CommanderConnectionState) => {
    if (open !== session) {
      return;
    }
    open = null;
    session.timers.forEach(clearInterval);
    session.link.close();
    for (const answer of session.reads.values()) {
      answer({ ok: false, reason: 'no-connection' });
    }
    session.reads.clear();
    session.diagnosis?.answer({ ok: false, reason: 'no-connection' });
    setState(next);
    await session.wire?.close();
  };

  const fail = (session: Open, reason: CommanderFailure) => close(session, { status: 'failed', reason });

  /** The pictures live in the deck, so there is nothing to ask for until one is there. */
  const askForFiles = (session: Open) => {
    const hasDeck = state.status === 'connected' && state.device.modules.some(({ type }) => type === 'deck');
    if (hasDeck && !session.askedForFiles) {
      session.link.send({ case: 'request', value: { kind: RequestKind.KEY_FILE_LIST } });
    }
    session.askedForFiles = hasDeck;
  };

  const receive = (session: Open, message: CommanderMessage) => {
    const { body } = message;
    if (body.case === 'hello') {
      const { deviceUid, name, fwVersion, protocolVersion, role } = body.value;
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
                protocol: protocolVersion,
                modules: [],
                chainBroken: false,
                profiles: [],
                activeProfileId: null,
                power: null,
                edgeFault: null,
                settings: null,
                storage: null,
                locked: false,
                keyPages: {},
                versions: null,
                log: null,
                batteries: {},
                touring: false,
              },
            }
          : {
              status: 'incompatible',
              uid: uidText(deviceUid),
              type: role === Role.DECK ? 'deck' : 'core',
              name,
              firmware: firmwareText(fwVersion),
              protocol: protocolVersion,
            },
      );
      session.link.send({
        case: 'helloAck',
        value: { protocolVersion: PROTOCOL_VERSION, accepted, unixTimeMs: BigInt(Date.now()) },
      });
      if (accepted) {
        session.link.send({ case: 'request', value: { kind: RequestKind.SETTINGS } });
      }
      return;
    }
    if (body.case === 'firmwareStatus') {
      const status = toUpdateStatus(body.value);
      if (status) {
        updateListeners.forEach((listener) => listener(status));
      }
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
    const before = state.device.modules;
    switch (body.case) {
      case 'inventory':
        // The inventory has no reasons, so a module that has not changed its state keeps the one it gave.
        patchDevice({
          modules: body.value.modules.map((item) => {
            const module = toModule(item);
            const known = before.find(({ uid, state }) => uid === module.uid && state === module.state);
            return { ...module, fault: known?.fault ?? null };
          }),
          chainBroken: body.value.chainBroken,
        });
        askForFiles(session);
        break;
      case 'moduleEvent': {
        const { module, fault } = body.value;
        if (!module) {
          patchDevice({ edgeFault: toEdgeFault(fault) });
          break;
        }
        const changed = toModule(module, fault);
        const isIt = ({ uid }: { uid: string }) => uid === changed.uid;
        patchDevice({
          modules:
            module.state === ModuleState.DETACHED
              ? before.filter((item) => !isIt(item))
              : before.some(isIt)
                ? before.map((item) => (isIt(item) ? changed : item))
                : [...before, changed],
        });
        askForFiles(session);
        break;
      }
      case 'profileList':
        patchDevice({
          profiles: body.value.profiles.map(({ id, name, revision }) => ({ id, name, revision })),
          activeProfileId: body.value.activeId || null,
        });
        break;
      case 'keyFileList': {
        const { files, offset, total, freeBytes } = body.value;
        session.files = [...session.files.slice(0, offset), ...files.map(toKeyFile)];
        if (session.files.length >= total) {
          patchDevice({ storage: { files: session.files, freeBytes } });
        }
        break;
      }
      case 'powerStatus': {
        const power = toPower(body.value);
        patchDevice({ power, edgeFault: power.cutEdges.length > 0 ? state.device.edgeFault : null });
        break;
      }
      case 'settings': {
        const settings = toSettings(body.value);
        patchDevice({ settings, name: settings.name || state.device.name });
        break;
      }
      case 'lockState':
        patchDevice({ locked: body.value.locked && !body.value.trusted });
        break;
      case 'versions':
        patchDevice({ versions: { modules: body.value.modules.map(toModuleVersion), readAt: Date.now() } });
        break;
      case 'deviceLog':
        patchDevice({ log: toLog(body.value) });
        break;
      case 'batteryStatus':
        patchDevice({
          batteries: { ...state.device.batteries, [uidText(body.value.moduleUid)]: body.value.percent },
        });
        break;
      case 'tourState':
        patchDevice({ touring: body.value.topic !== TourTopic.UNSPECIFIED });
        break;
      case 'ping':
        // The request goes after the ping, so its answer cannot come first.
        if (session.diagnosis?.ping === body.value.number) {
          session.diagnosis.latencyMs = performance.now() - session.diagnosis.sentAt;
        }
        break;
      case 'diagnostics':
        if (session.diagnosis?.latencyMs != null) {
          session.diagnosis.answer({ ok: true, value: toDiagnostics(body.value, session.diagnosis.latencyMs) });
        }
        break;
      case 'keyPage':
        patchDevice({
          keyPages: {
            ...state.device.keyPages,
            [uidText(body.value.moduleUid)]: { page: body.value.page, visible: body.value.visible },
          },
        });
        break;
    }
  };

  const openWire = async (transport: CommanderTransport, session: Open, retries: number): Promise<CommanderWire> => {
    for (let left = retries; ; left -= 1) {
      try {
        return await transport.open({
          onBytes: (chunk) => session.link.receive(chunk),
          onLost: () => void fail(session, 'lost'),
        });
      } catch (error) {
        const busy = error instanceof CommanderTransportError && error.reason === 'port-busy';
        if (!busy || left === 0 || open !== session) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, BUSY_RETRY_MS));
      }
    }
  };

  const connect = async (transport: CommanderTransport, { waitForPort = false } = {}) => {
    if (open) {
      return;
    }
    const session: Open = {
      link: new Link({
        side: 'host',
        write: (frame) => (session.wire ? session.wire.write(frame) : session.early.push(frame)),
        onMessage: (message) => receive(session, message),
        onTransferBegin: ({ content }) =>
          content.case === 'profile' && session.reads.has(content.value.id) ? ResultCode.OK : ResultCode.NOT_ALLOWED,
        onTransfer: ({ content }, data) => {
          if (content.case !== 'profile') {
            return ResultCode.NOT_ALLOWED;
          }
          const answer = session.reads.get(content.value.id);
          try {
            answer?.({ ok: true, value: decodeProfile(data) });
            return ResultCode.OK;
          } catch {
            answer?.({ ok: false, reason: 'failed' });
            return ResultCode.UNKNOWN_MESSAGE;
          }
        },
      }),
      wire: null,
      early: [],
      heardAt: Date.now(),
      timers: [],
      reads: new Map(),
      files: [],
      askedForFiles: false,
      pings: 0,
      diagnosis: null,
    };
    open = session;
    setState({ status: 'connecting' });

    let wire: CommanderWire;
    try {
      wire = await openWire(transport, session, waitForPort ? BUSY_RETRIES : 0);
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
    session.early.splice(0).forEach((frame) => wire.write(frame));

    const openedAt = Date.now();
    let frames = 0;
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
          session.pings += 1;
          session.link.send({ case: 'ping', value: { number: session.pings } });
        }
      }, PING_MS),
    );
  };

  const canUpdate = () => state.status === 'connected' || state.status === 'incompatible';

  const command = async (body: MessageBody, ready = state.status === 'connected'): Promise<CommanderResult> => {
    if (!open || !ready) {
      return { ok: false, reason: 'no-connection' };
    }
    try {
      await open.link.command(body);
      return { ok: true, value: undefined };
    } catch (error) {
      return { ok: false, reason: refusalOf(error) };
    }
  };

  const transfer = async (
    content: TransferContent,
    data: Uint8Array,
    onProgress?: (done: number, total: number) => void,
  ): Promise<CommanderResult> => {
    if (!open || state.status !== 'connected') {
      return { ok: false, reason: 'no-connection' };
    }
    try {
      const code = await open.link.transfer(content, data, onProgress).done;
      return code === ResultCode.OK
        ? { ok: true, value: undefined }
        : { ok: false, reason: named(REFUSALS[code] ?? 'failed') };
    } catch (error) {
      return { ok: false, reason: refusalOf(error) };
    }
  };

  const readProfile = async (id: number): Promise<CommanderResult<CommanderProfile>> => {
    const session = open;
    if (!session || state.status !== 'connected') {
      return { ok: false, reason: 'no-connection' };
    }
    if (session.reads.has(id)) {
      return { ok: false, reason: 'failed' };
    }
    return new Promise((resolve) => {
      const answer = (result: CommanderResult<CommanderProfile>) => {
        clearTimeout(timer);
        session.reads.delete(id);
        resolve(result);
      };
      const timer = setTimeout(() => answer({ ok: false, reason: 'no-connection' }), READ_TIMEOUT_MS);
      session.reads.set(id, answer);
      // The answer to the command says only that the content is on the way.
      void command({ case: 'profileRead', value: { id } }).then((asked) => {
        if (!asked.ok) {
          answer(asked);
        }
      });
    });
  };

  const writeProfile: CommanderSession['writeProfile'] = async (profile, onProgress) => {
    if (!open || state.status !== 'connected') {
      return { ok: false, reason: 'no-connection' };
    }
    if (!profileFits(profile)) {
      return { ok: false, reason: 'too-long' };
    }
    const result = await transfer(
      { case: 'profile', value: { id: profile.id, baseRevision: profile.revision } },
      encodeProfile(profile),
      onProgress,
    );
    return result.ok ? { ok: true, value: profile.revision + 1 } : result;
  };

  const sendPicture: CommanderSession['sendPicture'] = async (picture, onProgress) => {
    const { id, name, format, length, content } = picture;
    const result = await transfer(
      {
        case: 'keyFile',
        value: {
          id: uidBytes(id),
          name: fitText(name, LIMITS.keyFileName),
          format: format === 'jpeg' ? FileFormat.JPEG : FileFormat.GIF,
          length,
        },
      },
      content,
      onProgress,
    );
    if (result.ok && state.status === 'connected' && state.device.storage) {
      const { files, freeBytes } = state.device.storage;
      if (!files.some((file) => file.id === id)) {
        const storage = { files: [...files, { id, name, format, length }], freeBytes: Math.max(0, freeBytes - length) };
        patchDevice({ storage });
      }
    }
    return result;
  };

  const deletePicture: CommanderSession['deletePicture'] = async (id) => {
    const result = await command({ case: 'keyFileDelete', value: { id: uidBytes(id) } });
    if (result.ok && state.status === 'connected' && state.device.storage) {
      const { files, freeBytes } = state.device.storage;
      const gone = files.find((file) => file.id === id);
      patchDevice({
        storage: { files: files.filter((file) => file !== gone), freeBytes: freeBytes + (gone?.length ?? 0) },
      });
    }
    return result;
  };

  const diagnose: CommanderSession['diagnose'] = async () => {
    const session = open;
    if (!session || state.status !== 'connected') {
      return { ok: false, reason: 'no-connection' };
    }
    if (session.diagnosis) {
      return session.diagnosis.result;
    }
    const { promise, resolve } = Promise.withResolvers<CommanderResult<CommanderDiagnostics>>();
    const answer: Diagnosis['answer'] = (result) => {
      clearTimeout(timer);
      session.diagnosis = null;
      resolve(result);
    };
    const timer = setTimeout(() => answer({ ok: false, reason: 'no-connection' }), READ_TIMEOUT_MS);
    session.pings += 1;
    session.diagnosis = { ping: session.pings, sentAt: performance.now(), latencyMs: null, answer, result: promise };
    session.link.send({ case: 'ping', value: { number: session.pings } });
    session.link.send({ case: 'request', value: { kind: RequestKind.DIAGNOSTICS } });
    return promise;
  };

  const sendFirmware: CommanderSession['sendFirmware'] = async (firmware, onProgress) => {
    const image = fromFirmware(firmware);
    const session = open;
    if (!session || !canUpdate()) {
      return { ok: false, reason: 'no-connection' };
    }
    try {
      const code = await session.link.transfer(updateTransfer(image), image.content, onProgress).done;
      return code === ResultCode.OK
        ? { ok: true, value: undefined }
        : { ok: false, reason: code === ResultCode.BAD_VALUE ? 'bad-signature' : named(REFUSALS[code] ?? 'failed') };
    } catch (error) {
      return { ok: false, reason: refusalOf(error) };
    }
  };

  return {
    sendFirmware,
    installFirmware: (moduleUid, firmware) =>
      command(
        {
          case: 'firmwareInstall',
          value: { moduleUid: uidBytes(moduleUid), fwVersion: fromFirmware(firmware).fwVersion },
        },
        canUpdate(),
      ),
    subscribeUpdates: (listener) => {
      updateListeners.add(listener);
      return () => updateListeners.delete(listener);
    },
    readProfile,
    writeProfile,
    sendPicture,
    deletePicture,
    sendStill: (sourceId, number, jpeg) => transfer({ case: 'still', value: { sourceId, number } }, jpeg),
    activateProfile: (id) => command({ case: 'profileActivate', value: { id } }),
    deleteProfile: (id) => command({ case: 'profileDelete', value: { id } }),
    changeSettings: (change) => command({ case: 'settings', value: fromSettings(change) }),
    diagnose,
    refreshVersions: () => {
      if (state.status === 'connected') {
        for (const kind of [RequestKind.VERSIONS, RequestKind.LOG, RequestKind.POWER]) {
          open?.link.send({ case: 'request', value: { kind } });
        }
      }
    },
    identify: (moduleUid) =>
      command({ case: 'identify', value: { moduleUid: uidBytes(moduleUid), durationMs: IDENTIFY_MS } }),
    tell: (body) => {
      if (state.status === 'connected') {
        open?.link.send(body);
      }
    },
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
