import {
  type CommanderMessage,
  ControlKind,
  type ControlRef,
  Edge,
  FADER_POSITION_MAX,
  FileFormat,
  type KeyFile,
  type Module,
  ModuleState,
  ModuleType,
  PowerState,
  type PowerStatus,
} from '@moonbase/commander-protocol';

import type {
  CommanderControl,
  CommanderControlEvent,
  CommanderModule,
  CommanderModuleState,
  CommanderModuleType,
  CommanderPower,
} from '../models/commander-device.domain';
import type { CommanderKeyFile } from '../models/commander-picture.domain';

/** The one place where messages of the device become Studio's own types. */

const MODULE_TYPES: Partial<Record<ModuleType, CommanderModuleType>> = {
  [ModuleType.CORE]: 'core',
  [ModuleType.DECK]: 'deck',
  [ModuleType.STRIP_MASTER]: 'strip-master',
  [ModuleType.STRIP_CHANNEL]: 'strip-channel',
  [ModuleType.ENCODER_DECK]: 'encoder-deck',
  [ModuleType.BAY]: 'bay',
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

export const toModule = (module: Module): CommanderModule => ({
  uid: uidText(module.uid),
  type: MODULE_TYPES[module.type] ?? 'unknown',
  state: MODULE_STATES[module.state] ?? 'unknown',
  edge: module.edge === Edge.LEFT ? 'left' : module.edge === Edge.RIGHT ? 'right' : null,
  position: module.position,
  bay: module.bayUid.length > 0 ? { uid: uidText(module.bayUid), slot: module.baySlot } : null,
  firmware: firmwareText(module.fwVersion),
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

export const toPower = (power: PowerStatus): CommanderPower => ({
  state: POWER_STATES[power.state] ?? 'unknown',
  watts: ((power.contract?.millivolts ?? 0) * (power.contract?.milliamps ?? 0)) / 1_000_000,
  neededWatts: power.minSupplyWatts || null,
});

const toControl = (control: ControlRef | undefined): CommanderControl | null => {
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
