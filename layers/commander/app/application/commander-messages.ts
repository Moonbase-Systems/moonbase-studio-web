import {
  type CommanderMessage,
  ControlKind,
  type ControlRef,
  DeckIdle,
  DeckStart,
  DemoContent,
  type DemoControl,
  DemoFaders,
  DemoScene,
  type DemoState,
  type DeviceLog,
  type Diagnostics,
  Edge,
  FADER_POSITION_MAX,
  Feature,
  FileFormat,
  type FirmwareStatus,
  KeyCaptions,
  type KeyFile,
  Language,
  LockKind,
  type LockState,
  type Module,
  ModuleFault,
  ModuleState,
  ModuleType,
  type ModuleVersion,
  PowerState,
  type PowerStatus,
  type ReleaseNotes,
  RestartReason,
  type Settings,
  StartSound,
  StartStyle,
  StartTest,
  Theme,
  type UpdateImage,
  UpdateState,
} from '@moonbase/commander-protocol';

import type { CommanderLock } from '../models/commander-access.domain';
import type {
  CommanderControl,
  CommanderControlEvent,
  CommanderDeckIdle,
  CommanderDeckStart,
  CommanderDemo,
  CommanderDemoContent,
  CommanderDemoControl,
  CommanderDemoFaders,
  CommanderDemoScene,
  CommanderDemoStart,
  CommanderDiagnostics,
  CommanderEdgeFault,
  CommanderFault,
  CommanderFeature,
  CommanderKeyCaptions,
  CommanderModule,
  CommanderModuleState,
  CommanderModuleType,
  CommanderPower,
  CommanderSettings,
  CommanderSettingsChange,
  CommanderStartSound,
  CommanderStartStyle,
  CommanderTheme,
} from '../models/commander-device.domain';
import type { CommanderKeyFile } from '../models/commander-picture.domain';
import type {
  CommanderFirmware,
  CommanderOffer,
  CommanderRelease,
  CommanderUpdateState,
  CommanderUpdateStatus,
} from '../models/commander-update.domain';
import type {
  CommanderLog,
  CommanderModuleVersion,
  CommanderRestartReason,
  CommanderStartTest,
} from '../models/commander-versions.domain';

/** The one place where messages of the device become Studio's own types. */

const MODULE_TYPES: Partial<Record<ModuleType, CommanderModuleType>> = {
  [ModuleType.CORE]: 'core',
  [ModuleType.DECK]: 'deck',
  [ModuleType.STRIP_MASTER]: 'strip-master',
  [ModuleType.STRIP_CHANNEL]: 'strip-channel',
  [ModuleType.ENCODER_DECK]: 'encoder-deck',
  [ModuleType.BAY]: 'bay',
};

const MODULE_TYPE_LIST = Object.keys(MODULE_TYPES).map(Number) as ModuleType[];

const UPDATE_STATES: Partial<Record<UpdateState, CommanderUpdateState>> = {
  [UpdateState.WAITING]: 'waiting',
  [UpdateState.WRITING]: 'writing',
  [UpdateState.RESTARTING]: 'restarting',
  [UpdateState.DONE]: 'done',
  [UpdateState.ROLLED_BACK]: 'rolled-back',
  [UpdateState.FAILED]: 'failed',
};

const MODULE_STATES: Partial<Record<ModuleState, CommanderModuleState>> = {
  [ModuleState.STARTING]: 'starting',
  [ModuleState.READY]: 'ready',
  [ModuleState.LIMITED]: 'limited',
  [ModuleState.UPDATING]: 'updating',
  [ModuleState.INCOMPATIBLE]: 'incompatible',
  [ModuleState.OVER_LIMIT]: 'over-limit',
  [ModuleState.FAULT]: 'fault',
};

const FAULTS: Partial<Record<ModuleFault, CommanderFault>> = {
  [ModuleFault.FADER_STALL]: 'fader-stall',
  [ModuleFault.FADER_MISSING]: 'fader-missing',
  [ModuleFault.FADER_VERSION]: 'fader-version',
  [ModuleFault.BUS_ERRORS]: 'bus-errors',
  [ModuleFault.BAY_FUSE]: 'bay-fuse',
  [ModuleFault.ADDRESS_CONFLICT]: 'address-conflict',
};

const EDGE_FAULTS: Partial<Record<ModuleFault, CommanderEdgeFault>> = {
  [ModuleFault.EDGE_OVERCURRENT]: 'overcurrent',
  [ModuleFault.EDGE_BUS_STUCK]: 'bus-stuck',
};

const POWER_STATES: Partial<Record<PowerState, CommanderPower['state']>> = {
  [PowerState.FULL]: 'full',
  [PowerState.LIMITED]: 'limited',
  [PowerState.PD_REQUIRED]: 'pd-required',
  [PowerState.PD_TOO_WEAK]: 'pd-too-weak',
};

const CONTROL_KINDS: Partial<Record<ControlKind, CommanderControl['kind']>> = {
  [ControlKind.KEY]: 'key',
  [ControlKind.ENCODER]: 'encoder',
  [ControlKind.FADER]: 'fader',
};

export const uidText = (uid: Uint8Array): string =>
  Array.from(uid, (byte) => byte.toString(16).padStart(2, '0')).join('');

/** `fw_version` is `(major << 16) | (minor << 8) | patch`. */
export const firmwareText = (version: number): string =>
  `${(version >>> 16) & 0xffff}.${(version >>> 8) & 0xff}.${version & 0xff}`;

const firmwareNumber = (text: string): number => {
  const [major = 0, minor = 0, patch = 0] = text.split('.').map(Number);
  return ((major << 16) | (minor << 8) | patch) >>> 0;
};

export const toFirmware = ({
  moduleType,
  fwVersion,
  oldestAllowed,
  signature,
  content,
}: UpdateImage): CommanderFirmware => ({
  type: MODULE_TYPES[moduleType] ?? 'unknown',
  version: firmwareText(fwVersion),
  oldest: firmwareText(oldestAllowed),
  signature,
  content,
});

export const fromFirmware = ({ type, version, oldest, signature, content }: CommanderFirmware): UpdateImage => ({
  moduleType: MODULE_TYPE_LIST.find((known) => MODULE_TYPES[known] === type) ?? ModuleType.UNSPECIFIED,
  fwVersion: firmwareNumber(version),
  oldestAllowed: firmwareNumber(oldest),
  signature,
  content,
});

export const toRelease = (
  { fwVersion, oldestAllowed, signature, content }: UpdateImage,
  { notes }: Pick<ReleaseNotes, 'notes'>,
): CommanderRelease => ({
  version: firmwareText(fwVersion),
  oldest: firmwareText(oldestAllowed),
  notes: notes.map(({ titlePl, titleEn, textPl, textEn }) => ({
    title: { pl: titlePl, en: titleEn },
    text: { pl: textPl, en: textEn },
  })),
  signature,
  content,
});

/** The list of changes travels as an image without a module. */
export const fromRelease = ({ version, oldest, signature, content }: CommanderRelease): UpdateImage => ({
  moduleType: ModuleType.UNSPECIFIED,
  fwVersion: firmwareNumber(version),
  oldestAllowed: firmwareNumber(oldest),
  signature,
  content,
});

export const fromOffer = ({ version, seconds, modules, host }: CommanderOffer) => ({
  fwVersion: firmwareNumber(version),
  durationS: seconds,
  moduleCount: modules,
  hostName: host,
});

export const toUpdateStatus = ({
  moduleUid,
  state,
  percent,
  fwVersion,
}: FirmwareStatus): CommanderUpdateStatus | null => {
  const known = UPDATE_STATES[state];
  return known ? { uid: uidText(moduleUid), state: known, percent, version: firmwareText(fwVersion) } : null;
};

const toEdge = (edge: Edge) => (edge === Edge.LEFT ? 'left' : edge === Edge.RIGHT ? 'right' : null);

export const toEdgeFault = (fault: ModuleFault): CommanderEdgeFault | null => EDGE_FAULTS[fault] ?? null;

export const toModule = (module: Module, fault = ModuleFault.UNSPECIFIED): CommanderModule => ({
  uid: uidText(module.uid),
  type: MODULE_TYPES[module.type] ?? 'unknown',
  state: MODULE_STATES[module.state] ?? 'unknown',
  fault: FAULTS[fault] ?? null,
  edge: toEdge(module.edge),
  position: module.position,
  bay: module.bayUid.length > 0 ? { uid: uidText(module.bayUid), slot: module.baySlot } : null,
  firmware: firmwareText(module.fwVersion),
  board: module.hwRevision,
  keys: module.keyCount,
  encoders: module.encoderCount,
  faders: module.faderCount,
});

export const toKeyFile = ({ id, format, name, length }: KeyFile): CommanderKeyFile => ({
  id: uidText(id),
  format: format === FileFormat.JPEG ? 'jpeg' : 'gif',
  name,
  length,
});

export const toPower = (power: PowerStatus): CommanderPower => {
  const watts = ((power.contract?.millivolts ?? 0) * (power.contract?.milliamps ?? 0)) / 1_000_000;
  return {
    state: POWER_STATES[power.state] ?? 'unknown',
    watts,
    neededWatts: power.minSupplyWatts || null,
    cutEdges: watts > 0 ? power.edges.filter(({ enabled }) => !enabled).flatMap(({ edge }) => toEdge(edge) ?? []) : [],
  };
};

const THEMES: Record<CommanderTheme, Theme> = { dark: Theme.DARK, light: Theme.LIGHT, host: Theme.HOST };
const DECK_IDLES: Record<CommanderDeckIdle, DeckIdle> = {
  dark: DeckIdle.DARK,
  dim: DeckIdle.DIM,
  bright: DeckIdle.BRIGHT,
};
const LANGUAGES: Record<CommanderSettings['language'], Language> = { pl: Language.POLISH, en: Language.ENGLISH };

const START_STYLES: Record<CommanderStartStyle, StartStyle> = {
  default: StartStyle.DEFAULT,
  sunrise: StartStyle.SUNRISE,
  telemetry: StartStyle.TELEMETRY,
};
const DECK_STARTS: Record<CommanderDeckStart, DeckStart> = {
  'as-core': DeckStart.AS_CORE,
  sign: DeckStart.SIGN,
  wordmark: DeckStart.WORDMARK,
  tests: DeckStart.TESTS,
};
const START_SOUNDS: Record<CommanderStartSound, StartSound> = {
  off: StartSound.OFF,
  signal: StartSound.SIGNAL,
  pulse: StartSound.PULSE,
  orbit: StartSound.ORBIT,
};
const DEMO_CONTENTS: Record<CommanderDemoContent, DemoContent> = {
  show: DemoContent.SHOW,
  playground: DemoContent.PLAYGROUND,
  guide: DemoContent.GUIDE,
  session: DemoContent.SESSION,
};

const DEMO_SCENES: Record<CommanderDemoScene, DemoScene> = {
  breath: DemoScene.BREATH,
  wave: DemoScene.WAVE,
  mirror: DemoScene.MIRROR,
  chase: DemoScene.CHASE,
  mix: DemoScene.MIX,
};

const KEY_CAPTIONS: Record<CommanderKeyCaptions, KeyCaptions> = {
  always: KeyCaptions.ALWAYS,
  briefly: KeyCaptions.BRIEFLY,
  never: KeyCaptions.NEVER,
};

/** Studio's name of a value. `null` for a missing one and for one this Studio does not know. */
const nameIn = <Name extends string>(names: Record<Name, number>, value: number | undefined): Name | null =>
  (Object.keys(names) as Name[]).find((name) => names[name] === value) ?? null;

export const toSettings = (settings: Settings): CommanderSettings => ({
  name: settings.deviceName ?? '',
  theme: settings.theme === Theme.LIGHT ? 'light' : settings.theme === Theme.HOST ? 'host' : 'dark',
  language: settings.language === Language.ENGLISH ? 'en' : 'pl',
  brightnessPercent: settings.brightnessPercent ?? 0,
  brightnessAuto: settings.brightnessAuto ?? false,
  brightnessSensitivity: settings.brightnessSensitivity ?? null,
  keyCaptions: nameIn(KEY_CAPTIONS, settings.keyCaptions),
  sounds: settings.sounds ?? false,
  deckFullCharge: settings.deckFullCharge ?? false,
  deckSleepMinutes: settings.deckSleepMinutes ?? 0,
  deckIdle: settings.deckIdle === DeckIdle.BRIGHT ? 'bright' : settings.deckIdle === DeckIdle.DIM ? 'dim' : 'dark',
  deckIdleMinutes: settings.deckIdleMinutes ?? 0,
  deckShowsPercent: settings.deckShowsPercent ?? false,
  deckShowsTime: settings.deckShowsTime ?? false,
  deckShowsSpeed: settings.deckShowsSpeed ?? false,
  rawMeasurements: settings.rawMeasurements ?? false,
  startStyle: nameIn(START_STYLES, settings.startStyle),
  deckStart: nameIn(DECK_STARTS, settings.deckStart),
  faderSweep: settings.faderSweep ?? null,
  startSound: nameIn(START_SOUNDS, settings.startSound),
  reduceMotion: settings.reduceMotion ?? null,
  hints: settings.hints ?? null,
  demoContent: nameIn(DEMO_CONTENTS, settings.demoContent),
  demoSound: settings.demoSound ?? null,
});

const DEMO_FADERS: Record<CommanderDemoFaders, DemoFaders> = {
  follow: DemoFaders.FOLLOW,
  mirror: DemoFaders.MIRROR,
  free: DemoFaders.FREE,
};

const FEATURES: Record<CommanderFeature, Feature> = {
  'reset-decks': Feature.RESET_DECKS,
  'go-back': Feature.GO_BACK,
  'tour-start': Feature.TOUR_START,
  'lock-change': Feature.LOCK_CHANGE,
  'demo-control': Feature.DEMO_CONTROL,
  'lock-code': Feature.LOCK_CODE,
};

/** Without the ones that this Studio does not know. */
export const toFeatures = (features: Feature[]): CommanderFeature[] =>
  features.flatMap((feature) => nameIn(FEATURES, feature) ?? []);

export const fromDemoControl = (wanted: CommanderDemoControl): DemoControl['control'] => {
  if ('scene' in wanted) {
    return { case: 'scene', value: DEMO_SCENES[wanted.scene] };
  }
  if ('faders' in wanted) {
    return { case: 'faders', value: DEMO_FADERS[wanted.faders] };
  }
  return { case: 'next' in wanted ? 'next' : 'play', value: true };
};

export const toDemo = ({ content, scene, step, sound, shopCodeSet, faders }: DemoState): CommanderDemo => ({
  content: nameIn(DEMO_CONTENTS, content),
  scene: nameIn(DEMO_SCENES, scene),
  step: step || null,
  faders: nameIn(DEMO_FADERS, faders),
  sound,
  shopCodeSet,
});

export const fromDemoStart = ({ content, sound, shopMode }: CommanderDemoStart) => ({
  content: DEMO_CONTENTS[content],
  sound,
  shopMode,
});

const LOCK_KINDS: Partial<Record<LockKind, CommanderLock['kind']>> = {
  [LockKind.PIN]: 'pin',
  [LockKind.PATTERN]: 'pattern',
};

export const toLock = ({ kind, locked, minutes, trusted }: LockState): CommanderLock => ({
  kind: LOCK_KINDS[kind] ?? null,
  locked,
  minutes,
  trusted,
});

/** Only what is in `change` is written on the device. */
export const fromSettings = ({
  name,
  theme,
  language,
  deckIdle,
  startStyle,
  deckStart,
  startSound,
  demoContent,
  keyCaptions,
  ...rest
}: CommanderSettingsChange) => ({
  ...rest,
  ...(name === undefined ? {} : { deviceName: name }),
  ...(theme === undefined ? {} : { theme: THEMES[theme] }),
  ...(language === undefined ? {} : { language: LANGUAGES[language] }),
  ...(deckIdle === undefined ? {} : { deckIdle: DECK_IDLES[deckIdle] }),
  ...(startStyle === undefined ? {} : { startStyle: START_STYLES[startStyle] }),
  ...(deckStart === undefined ? {} : { deckStart: DECK_STARTS[deckStart] }),
  ...(startSound === undefined ? {} : { startSound: START_SOUNDS[startSound] }),
  ...(keyCaptions === undefined ? {} : { keyCaptions: KEY_CAPTIONS[keyCaptions] }),
  ...(demoContent === undefined ? {} : { demoContent: DEMO_CONTENTS[demoContent] }),
});

export const toDiagnostics = (diagnostics: Diagnostics, latencyMs: number): CommanderDiagnostics => ({
  latencyMs,
  uptimeSeconds: diagnostics.uptimeS,
  crcErrors: diagnostics.crcErrors,
  modules: diagnostics.modules.map(({ moduleUid, frames, crcErrors, retries }) => ({
    uid: uidText(moduleUid),
    frames,
    crcErrors,
    retries,
  })),
});

export const toControl = (control: ControlRef | undefined): CommanderControl | null => {
  const kind = control && CONTROL_KINDS[control.kind];
  return control && kind ? { moduleUid: uidText(control.moduleUid), kind, index: control.index } : null;
};

/** What a hand did, or `null` when the message is something else or names no control. */
export const toControlEvent = ({ body }: CommanderMessage): CommanderControlEvent | null => {
  if (body.case !== 'keyEvent' && body.case !== 'encoderEvent' && body.case !== 'faderEvent') {
    return null;
  }
  const control = toControl(body.value.control);
  if (!control) {
    return null;
  }
  switch (body.case) {
    case 'keyEvent': {
      const { down, held, page } = body.value;
      return { type: 'key', control, page, phase: held ? 'held' : down ? 'down' : 'up' };
    }
    case 'encoderEvent':
      return { type: 'encoder', control, delta: body.value.delta, pressed: body.value.down };
    case 'faderEvent':
      return {
        type: 'fader',
        control,
        position: Math.min(1, body.value.position / FADER_POSITION_MAX),
        touched: body.value.touch,
      };
  }
};

/** Zero is how the device says that it does not know. */
const known = (version: number) => (version === 0 ? null : firmwareText(version));

export const toModuleVersion = (version: ModuleVersion): CommanderModuleVersion => ({
  uid: uidText(version.moduleUid),
  firmware: firmwareText(version.fwVersion),
  build:
    version.buildCommit === 0
      ? null
      : {
          commit: version.buildCommit.toString(16).padStart(8, '0'),
          time: version.buildTime || null,
          modified: version.buildModified,
        },
  previous: known(version.previousFwVersion),
  copy: version.runningCopy,
  oldest: known(version.oldestAllowed),
  needed: known(version.neededFwVersion),
  fader:
    version.faderFwVersion === 0
      ? null
      : {
          firmware: firmwareText(version.faderFwVersion),
          protocol: `${version.faderProtocol >>> 8}.${version.faderProtocol & 0xff}`,
        },
  radio: known(version.radioFwVersion),
});

const RESTARTS: Partial<Record<RestartReason, CommanderRestartReason>> = {
  [RestartReason.POWER]: 'power',
  [RestartReason.USER]: 'user',
  [RestartReason.UPDATE]: 'update',
  [RestartReason.ROLLBACK]: 'rollback',
  [RestartReason.FAULT]: 'fault',
  [RestartReason.WATCHDOG]: 'watchdog',
  [RestartReason.BROWNOUT]: 'brownout',
};

const START_TESTS: Partial<Record<StartTest, CommanderStartTest>> = {
  [StartTest.SCREEN]: 'screen',
  [StartTest.TOUCH]: 'touch',
  [StartTest.BUS]: 'bus',
  [StartTest.RADIO]: 'radio',
  [StartTest.POWER]: 'power',
  [StartTest.MEMORY]: 'memory',
  [StartTest.SOFTWARE]: 'software',
  [StartTest.MODULES]: 'modules',
};

export const toLog = (log: DeviceLog): CommanderLog => ({
  uptimeSeconds: log.uptimeS,
  lastRestart: RESTARTS[log.lastRestart] ?? 'unknown',
  lastRestartTime: log.lastRestartTime || null,
  restartsAfterFault: log.restartsAfterFault,
  lastFailedTest: START_TESTS[log.lastFailedTest] ?? null,
  lastFailedTestTime: log.lastFailedTestTime || null,
  rollbacks: log.rollbacks,
  hardwareTestTime: log.hardwareTestTime || null,
  hardwareTestWarnings: log.hardwareTestWarnings,
});
