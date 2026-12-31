import {
  type CommanderMessage,
  ControlKind,
  FileFormat,
  fitText,
  LIMITS,
  Link,
  LinkError,
  LockCodeState,
  type MessageBody,
  ModuleState,
  PairingState,
  ProjectKind,
  ProjectPhase,
  PROTOCOL_VERSION,
  RequestKind,
  RESET_DECKS_TIMEOUT_MS,
  ResultCode,
  Role,
  startCablePairing,
  TourTopic,
  type TransferContent,
  UnlockError,
  type UpdateImage,
  updateTransfer,
} from '@moonbase/commander-protocol';

import {
  type CommanderKey,
  type CommanderLockChange,
  type CommanderPairResult,
  type CommanderProof,
  type CommanderUnlockResult,
  NO_LOCK,
} from '../models/commander-access.domain';
import type { CommanderConnectionState, CommanderFailure } from '../models/commander-connection.domain';
import {
  asksForCode,
  type CommanderControlEvent,
  type CommanderDemoControl,
  type CommanderDemoStart,
  type CommanderDevice,
  type CommanderDiagnostics,
  type CommanderResetScope,
  type CommanderSettingsChange,
  type CommanderTourTopic,
  fadersToCalibrate,
  isClosed,
  playsAlone,
} from '../models/commander-device.domain';
import type { CommanderShown } from '../models/commander-live.domain';
import type { CommanderKeyFile, CommanderPicture } from '../models/commander-picture.domain';
import type { CommanderProfile, CommanderRefusal, CommanderResult } from '../models/commander-profile.domain';
import type {
  CommanderProjectKind,
  CommanderProjectPhase,
  CommanderProjectRequest,
} from '../models/commander-project.domain';
import type {
  CommanderFirmware,
  CommanderOffer,
  CommanderOfferAnswer,
  CommanderRelease,
  CommanderUpdateStatus,
} from '../models/commander-update.domain';
import { type CommanderTransport, CommanderTransportError, type CommanderWire } from '../ports/commander-transport';
import {
  firmwareText,
  fromDemoControl,
  fromDemoStart,
  fromFirmware,
  fromOffer,
  fromRelease,
  fromSettings,
  toControlEvent,
  toDemo,
  toDiagnostics,
  toEdgeFault,
  toFeatures,
  toKeyFile,
  toLock,
  toLog,
  toModule,
  toModuleVersion,
  toPower,
  toSettings,
  toUpdateStatus,
  uidText,
} from './commander-messages';
import { decodeProfile, encodeProfile, profileFits, uidBytes } from './commander-profile-messages';
import { shownInDemo } from './commander-state-messages';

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
/** The next message of a pairing follows at once. */
const PAIRING_STEP_MS = 3000;
/** The question for the code follows the refusal at once. */
const CODE_QUESTION_MS = 3000;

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

const TOUR_TOPICS: Partial<Record<TourTopic, CommanderTourTopic>> = {
  [TourTopic.LIVE_SCENE]: 'live-scene',
  [TourTopic.LIVE_MIX]: 'live-mix',
  [TourTopic.LIVE_OUTPUT]: 'live-output',
};

const PROJECT_KINDS: Partial<Record<ProjectKind, CommanderProjectKind>> = {
  [ProjectKind.DEMO]: 'demo',
  [ProjectKind.TOUR]: 'tour',
};
const PROJECT_KIND_CODES: Record<CommanderProjectKind, ProjectKind> = {
  demo: ProjectKind.DEMO,
  tour: ProjectKind.TOUR,
};
const PROJECT_PHASES: Record<CommanderProjectPhase, ProjectPhase> = {
  opening: ProjectPhase.OPENING,
  ready: ProjectPhase.READY,
  closed: ProjectPhase.CLOSED,
  refused: ProjectPhase.REFUSED,
};

export type CommanderSession = {
  getState(): CommanderConnectionState;
  subscribe(listener: (state: CommanderConnectionState) => void): () => void;
  /** Events of the controls bypass the state: a fader sends tens of them a second. */
  subscribeEvents(listener: (event: CommanderControlEvent) => void): () => void;
  /** What changed on the controls while the device plays a demo by itself, by `controlKey`. Up to ten times a second. */
  subscribeDemo(listener: (shown: ReadonlyMap<string, CommanderShown>) => void): () => void;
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
  /** Puts the list of changes on the device, for the offer of the same version. */
  sendRelease(release: CommanderRelease): Promise<CommanderResult>;
  /** Shows the update on the screen of the device, in place of the offer before. */
  offerFirmware(offer: CommanderOffer): Promise<CommanderResult>;
  /** Takes the offer and its list of changes off the device. */
  withdrawOffer(): Promise<CommanderResult>;
  /** What the person has chosen under the offer. After a yes the device waits 20 s for the first image. */
  subscribeAnswers(listener: (answer: CommanderOfferAnswer) => void): () => void;
  /** What the device says about its update, also again after it has restarted. */
  subscribeUpdates(listener: (status: CommanderUpdateStatus) => void): () => void;
  /** Asks for the versions, the log and the cell again. The answers go into the state. An older firmware stays silent. */
  refreshVersions(): void;
  /**
   * Pairs this app with the device over the cable. A device with a lock asks for its code first: `onAsked` tells when the
   * question opens and when it is gone.
   */
  pair(name: string, onAsked: (asked: boolean) => void): Promise<CommanderPairResult>;
  /** `id` as in the list of pairings. */
  removePairing(id: string, onAsked?: (asked: boolean) => void): Promise<CommanderResult>;
  /** Nobody waits for the code any more: the command does not go again, also after the right one. */
  leaveCode(): void;
  /** Asks for a challenge and answers it with the proof: ends the shop mode, takes the lock off, or earns trust. */
  unlock(prove: CommanderProof): Promise<CommanderUnlockResult>;
  /** Refused during a stream and a recording. With `shopMode` only a proof ends it, not `stopDemo`. */
  startDemo(demo: CommanderDemoStart): Promise<CommanderResult>;
  stopDemo(): Promise<CommanderResult>;
  /** Ends the tutorial of the device. */
  stopTour(): Promise<CommanderResult>;
  /** Erases what is chosen. The device restarts right after its answer. Refused during a stream, a recording and an update. */
  factoryReset(scope: CommanderResetScope, onAsked?: (asked: boolean) => void): Promise<CommanderResult>;
  /** Starts `core` with the program it had before. It restarts right after its answer. */
  goBack(onAsked?: (asked: boolean) => void): Promise<CommanderResult>;
  /** The tutorial on the screen of the device: the whole one, or only the chapters of its modules. */
  startTour(whole: boolean): Promise<CommanderResult>;
  /** Closes a lock that is set, or changes its time. The time only for a trusted Studio, the code never. */
  changeLock(change: CommanderLockChange): Promise<CommanderResult>;
  controlDemo(control: CommanderDemoControl): Promise<CommanderResult>;
  /** The device wants a project of Studio for its demo or tutorial, or no longer. Without a listener it is refused. */
  subscribeProjects(listener: (request: CommanderProjectRequest) => void): () => void;
  /** The answer to a request, and later the end from this side. The device waits 5 s for the first one. */
  tellProject(kind: CommanderProjectKind, phase: CommanderProjectPhase): void;
  /** Lends a profile for as long as the project is open. The device keeps nothing of it. */
  lendProfile(profile: CommanderProfile): Promise<CommanderResult>;
  /** Every fader that can move goes over its whole range, as many at a time as the power allows. The device does not tell when it ends. */
  calibrateFaders(): Promise<CommanderResult>;
  /** Makes the module blink. For a bay the modules inside do. */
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
  pairing: PairingAttempt | null;
  codeQuestion: CodeQuestion | null;
};

/** A command that waits until the person has entered the code of the lock on the device. */
type CodeQuestion = {
  onStatus(state: LockCodeState): void;
  end(reason: CommanderRefusal): void;
  leave(): void;
};

/** What the messages of the device do to the pairing that runs. */
type PairingAttempt = {
  onStatus(state: PairingState): void;
  onOffer(publicKey: Uint8Array): Promise<void>;
  onList(): void;
  end(result: CommanderPairResult): void;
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
  const demoListeners = new Set<(shown: ReadonlyMap<string, CommanderShown>) => void>();
  const updateListeners = new Set<(status: CommanderUpdateStatus) => void>();
  const answerListeners = new Set<(answer: CommanderOfferAnswer) => void>();
  const projectListeners = new Set<(request: CommanderProjectRequest) => void>();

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
  /** A trusted app works on a locked device, but some things wait for its lock too, such as a demo. */
  const named = (reason: CommanderRefusal): CommanderRefusal => {
    if (reason !== 'locked' || state.status !== 'connected') {
      return reason;
    }
    const { device } = state;
    return isClosed(device) || (device.lock.locked && !device.shopMode) ? 'device-locked' : reason;
  };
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
    session.pairing?.end({ ok: false, reason: 'no-connection' });
    session.codeQuestion?.end('no-connection');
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
      const { deviceUid, name, fwVersion, protocolVersion, role, features } = body.value;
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
                features: toFeatures(features),
                modules: [],
                chainBroken: false,
                profiles: [],
                activeProfileId: null,
                power: null,
                edgeFault: null,
                settings: null,
                storage: null,
                lock: NO_LOCK,
                demo: null,
                shopMode: false,
                pairings: null,
                keyPages: {},
                versions: null,
                log: null,
                batteries: {},
                tour: null,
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
        for (const kind of [RequestKind.SETTINGS, RequestKind.PAIRING_LIST]) {
          session.link.send({ case: 'request', value: { kind } });
        }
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
        patchDevice({ lock: toLock(body.value) });
        break;
      case 'demoState':
        patchDevice({ demo: toDemo(body.value), shopMode: body.value.shopMode });
        break;
      case 'stateUpdate':
        if (playsAlone(state.device)) {
          const shown = shownInDemo(body.value);
          demoListeners.forEach((listener) => listener(shown));
        }
        break;
      case 'projectRequest': {
        const { open: wanted } = body.value;
        const kind = PROJECT_KINDS[body.value.kind];
        if (kind && projectListeners.size > 0) {
          projectListeners.forEach((listener) => listener({ kind, open: wanted }));
          break;
        }
        // Without an answer the device would wait for one.
        session.link.send({
          case: 'projectStatus',
          value: { kind: body.value.kind, phase: wanted ? ProjectPhase.REFUSED : ProjectPhase.CLOSED },
        });
        break;
      }
      case 'pairingList':
        patchDevice({ pairings: body.value.pairings.map(({ id, name }) => ({ id: uidText(id), name })) });
        session.pairing?.onList();
        break;
      case 'pairingStatus':
        session.pairing?.onStatus(body.value.state);
        break;
      case 'lockCodeStatus':
        session.codeQuestion?.onStatus(body.value.state);
        break;
      case 'pairingOffer':
        void session.pairing?.onOffer(body.value.publicKey);
        break;
      case 'versions':
        patchDevice({ versions: { modules: body.value.modules.map(toModuleVersion), readAt: Date.now() } });
        break;
      case 'deviceLog':
        patchDevice({ log: toLog(body.value) });
        break;
      case 'firmwareAnswer': {
        const answer = { version: firmwareText(body.value.fwVersion), accepted: body.value.accepted };
        answerListeners.forEach((listener) => listener(answer));
        break;
      }
      case 'batteryStatus':
        patchDevice({
          batteries: { ...state.device.batteries, [uidText(body.value.moduleUid)]: body.value.percent },
        });
        break;
      case 'tourState':
        patchDevice({
          tour:
            body.value.topic === TourTopic.UNSPECIFIED
              ? null
              : {
                  topic: TOUR_TOPICS[body.value.topic] ?? 'device',
                  step: body.value.step,
                  steps: body.value.steps,
                },
        });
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
      pairing: null,
      codeQuestion: null,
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

  const command = async (
    body: MessageBody,
    ready = state.status === 'connected',
    timeoutMs?: number,
  ): Promise<CommanderResult> => {
    if (!open || !ready) {
      return { ok: false, reason: 'no-connection' };
    }
    try {
      await open.link.command(body, timeoutMs);
      return { ok: true, value: undefined };
    } catch (error) {
      const decksErased = body.case === 'factoryReset' && error instanceof LinkError ? error.detail : 0;
      return { ok: false, reason: refusalOf(error), ...(decksErased > 0 ? { decksErased } : {}) };
    }
  };

  /**
   * For the commands that a device with a lock takes only after its code, which the person enters on its screen. After the
   * right code the same command goes again. `onAsked` tells when the question opens and closes.
   */
  const commandWithCode = async (
    body: MessageBody,
    onAsked: (asked: boolean) => void = () => undefined,
    timeoutMs?: number,
  ): Promise<CommanderResult> => {
    const session = open;
    if (!session || state.status !== 'connected' || !asksForCode(state.device)) {
      return command(body, undefined, timeoutMs);
    }
    if (session.codeQuestion) {
      return { ok: false, reason: 'busy' };
    }
    return new Promise<CommanderResult>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      /** The question may open before the refusal of the command is handled here. */
      let asked = false;
      let left = false;

      const finish = (result: CommanderResult) => {
        clearTimeout(timer);
        if (session.codeQuestion === question) {
          session.codeQuestion = null;
          onAsked(false);
          resolve(result);
        }
      };
      const send = async () => {
        const result = await command(body, undefined, timeoutMs);
        if (result.ok || (result.reason !== 'locked' && result.reason !== 'device-locked')) {
          finish(result);
        } else if (!asked && session.codeQuestion === question) {
          timer = setTimeout(() => finish({ ok: false, reason: 'device-locked' }), CODE_QUESTION_MS);
        }
      };
      const question: CodeQuestion = {
        end: (reason) => finish({ ok: false, reason }),
        // A command that is on its way after the right code still gets its answer.
        leave: () => {
          left = true;
          if (asked) {
            finish({ ok: false, reason: 'no-code' });
          }
        },
        onStatus: (status) => {
          clearTimeout(timer);
          if (status === LockCodeState.ASKED && !left) {
            asked = true;
            onAsked(true);
          } else if (status === LockCodeState.RIGHT) {
            asked = false;
            onAsked(false);
            void send();
          } else {
            finish({ ok: false, reason: 'no-code' });
          }
        },
      };
      session.codeQuestion = question;
      void send();
    });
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

  /** An image or a list of changes. The device checks the signature. */
  const sendSigned = async (
    image: UpdateImage,
    onProgress?: (done: number, total: number) => void,
  ): Promise<CommanderResult> => {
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

  const factoryReset: CommanderSession['factoryReset'] = async (scope, onAsked) => {
    const result = await commandWithCode(
      { case: 'factoryReset', value: scope },
      onAsked,
      scope.decks ? RESET_DECKS_TIMEOUT_MS : undefined,
    );
    if (result.ok) {
      for (const kind of [RequestKind.SETTINGS, RequestKind.PAIRING_LIST, RequestKind.PROFILE_LIST]) {
        open?.link.send({ case: 'request', value: { kind } });
      }
      // The pictures of the keys go with the profiles, and a deck stays connected: it has to say so.
      if (scope.profiles && open) {
        open.askedForFiles = false;
        askForFiles(open);
      }
    }
    return result;
  };

  const pair: CommanderSession['pair'] = async (name, onAsked) => {
    const session = open;
    if (!session || state.status !== 'connected') {
      return { ok: false, reason: 'no-connection' };
    }
    if (session.pairing) {
      return { ok: false, reason: 'busy' };
    }
    return new Promise<CommanderPairResult>((resolve) => {
      const cable = startCablePairing('app');
      let key: CommanderKey | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      /** The question may open before the refusal of the offer is handled here. */
      let asked = false;

      const end = (result: CommanderPairResult) => {
        clearTimeout(timer);
        if (session.pairing === attempt) {
          session.pairing = null;
          onAsked(false);
          resolve(result);
        }
      };
      const wait = (reason: CommanderRefusal) => {
        clearTimeout(timer);
        timer = setTimeout(() => end({ ok: false, reason }), PAIRING_STEP_MS);
      };
      const offer = async () => {
        try {
          const { publicKey } = await cable;
          await session.link.command({ case: 'pairingOffer', value: { publicKey, name } });
          wait('failed');
        } catch (error) {
          const reason = refusalOf(error);
          // With a lock on the device the question for the code follows at once. Without the question it is just locked.
          if (reason === 'locked' || reason === 'device-locked') {
            if (!asked) {
              wait(state.status === 'connected' && state.device.shopMode ? 'locked' : 'device-locked');
            }
          } else {
            end({ ok: false, reason });
          }
        }
      };
      // Both sides have the same key only when the device lists the one that was made here.
      const check = () => {
        if (key && state.status === 'connected') {
          const id = uidText(key.id);
          if (state.device.pairings?.some((item) => item.id === id)) {
            end({ ok: true, key });
          }
        }
      };
      const attempt: PairingAttempt = {
        end,
        onList: check,
        onOffer: async (publicKey) => {
          try {
            key = await (await cable).finish(publicKey);
            check();
          } catch {
            end({ ok: false, reason: 'failed' });
          }
        },
        onStatus: (status) => {
          if (status === PairingState.CONFIRMING) {
            clearTimeout(timer);
            asked = true;
            onAsked(true);
          } else if (status === PairingState.OFFERED) {
            asked = false;
            onAsked(false);
            void offer();
          } else if (status === PairingState.REJECTED) {
            end({ ok: false, reason: 'rejected' });
          } else if (status === PairingState.EXPIRED) {
            end({ ok: false, reason: 'expired' });
          }
        },
      };
      session.pairing = attempt;
      void offer();
    });
  };

  const answerChallenge = async (prove: CommanderProof): Promise<CommanderUnlockResult> => {
    const session = open;
    if (!session || state.status !== 'connected') {
      return { ok: false, reason: 'no-connection' };
    }
    const { uid } = state.device;
    try {
      const challenge = await session.link.ask(
        { case: 'request', value: { kind: RequestKind.UNLOCK_CHALLENGE } },
        'unlockChallenge',
      );
      const value = await prove(uidBytes(uid), challenge);
      if (value.proof?.case === 'recovery' && challenge.pauseS > 0) {
        return { ok: false, reason: 'paused', seconds: challenge.pauseS };
      }
      await session.link.command({ case: 'unlock', value });
      return { ok: true };
    } catch (error) {
      if (error instanceof LinkError && error.reason === 'refused') {
        if (error.code === ResultCode.BAD_VALUE) {
          return { ok: false, reason: 'wrong' };
        }
        if (error.code === ResultCode.NOT_FOUND) {
          return { ok: false, reason: 'unknown-pairing' };
        }
      }
      return { ok: false, reason: error instanceof UnlockError ? 'wrong' : refusalOf(error) };
    }
  };

  /** A new challenge makes the one before worthless, so they go one after another. */
  let unlocking: Promise<unknown> = Promise.resolve();
  const unlock: CommanderSession['unlock'] = (prove) => {
    const answer = unlocking.then(() => answerChallenge(prove));
    unlocking = answer;
    return answer;
  };

  return {
    pair,
    unlock,
    removePairing: (id, onAsked) => commandWithCode({ case: 'pairingRemove', value: { id: uidBytes(id) } }, onAsked),
    leaveCode: () => open?.codeQuestion?.leave(),
    sendFirmware: (firmware, onProgress) => sendSigned(fromFirmware(firmware), onProgress),
    sendRelease: (release) => sendSigned(fromRelease(release)),
    offerFirmware: (offer) => command({ case: 'firmwareOffer', value: fromOffer(offer) }),
    withdrawOffer: () => command({ case: 'firmwareOffer', value: { fwVersion: 0 } }),
    subscribeAnswers: (listener) => {
      answerListeners.add(listener);
      return () => answerListeners.delete(listener);
    },
    factoryReset,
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
    startDemo: (demo) => command({ case: 'demoStart', value: fromDemoStart(demo) }),
    stopDemo: () => command({ case: 'demoStop', value: {} }),
    stopTour: () => command({ case: 'tourStop', value: {} }),
    goBack: (onAsked) => commandWithCode({ case: 'firmwareGoBack', value: {} }, onAsked),
    startTour: (whole) => command({ case: 'tourStart', value: { whole } }),
    changeLock: (change) => command({ case: 'lockChange', value: change }),
    controlDemo: (control) => command({ case: 'demoControl', value: { control: fromDemoControl(control) } }),
    subscribeProjects: (listener) => {
      projectListeners.add(listener);
      return () => projectListeners.delete(listener);
    },
    tellProject: (kind, phase) => {
      if (state.status === 'connected') {
        const value = { kind: PROJECT_KIND_CODES[kind], phase: PROJECT_PHASES[phase] };
        open?.link.send({ case: 'projectStatus', value });
      }
    },
    lendProfile: async (profile) =>
      profileFits(profile)
        ? transfer(
            { case: 'profile', value: { id: 0, baseRevision: 0, temporary: true } },
            encodeProfile({ ...profile, id: 0, revision: 0 }),
          )
        : { ok: false, reason: 'too-long' },
    calibrateFaders: async () => {
      if (state.status !== 'connected') {
        return { ok: false, reason: 'no-connection' };
      }
      const results = await Promise.all(
        fadersToCalibrate(state.device).map(({ uid }) =>
          command({
            case: 'faderCalibrate',
            value: { control: { moduleUid: uidBytes(uid), kind: ControlKind.FADER, index: 0 } },
          }),
        ),
      );
      return results.find(({ ok }) => !ok) ?? { ok: true, value: undefined };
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
    subscribeDemo: (listener) => {
      demoListeners.add(listener);
      return () => demoListeners.delete(listener);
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
