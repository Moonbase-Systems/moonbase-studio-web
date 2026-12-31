import type { CommanderControl } from './commander-device.domain';

/** Everything a control can do. The device does the last group by itself, also without Studio. */
export type CommanderActionKind =
  | 'scene-to-program'
  | 'scene-to-preview'
  | 'preview-to-program'
  | 'scene-next'
  | 'scene-previous'
  | 'director-scene'
  | 'orbit-scene'
  | 'camera-to-program'
  | 'director-mode-toggle'
  | 'director-pause-toggle'
  | 'director-switch-now'
  | 'stream-start'
  | 'stream-stop'
  | 'stream-toggle'
  | 'stream-resume'
  | 'recording-start'
  | 'recording-stop'
  | 'recording-toggle'
  | 'channel-volume'
  | 'master-volume'
  | 'overlay-volume'
  | 'channel-mute'
  | 'master-mute'
  | 'overlay-mute'
  | 'channel-solo'
  | 'channel-pan'
  | 'channel-trim'
  | 'channel-monitor'
  | 'push-to-talk'
  | 'push-to-mute'
  | 'effect-toggle'
  | 'effect-parameter'
  | 'sound-toggle'
  | 'video-toggle'
  | 'video-restart'
  | 'layer-toggle'
  | 'profile'
  | 'profile-next'
  | 'key-page'
  | 'key-page-next'
  | 'encoder-bank-next'
  | 'session-layout'
  | 'screen-view'
  | 'brightness'
  | 'brightness-auto-toggle';

export type CommanderAction = {
  kind: CommanderActionKind;
  /** Identifier in the project of Studio. Empty when the action needs none. */
  targetId: string;
  /** Number of the scene, profile, page, layout or view. */
  number: number;
  /** Name of the effect parameter. */
  parameter: string;
};

export type CommanderGesture = 'press' | 'hold' | 'turn' | 'move';

export type CommanderRange = {
  min: number;
  max: number;
  step: number;
  curve: 'linear' | 'audio';
};

export type CommanderMapping = {
  control: CommanderControl;
  /** Page of deck keys, from 0. */
  page: number;
  gesture: CommanderGesture;
  action: CommanderAction;
  label: string;
  /** 0xRRGGBB, 0 for the colour of the action. */
  color: number;
  holdMs: number;
  /** `null`: the natural range of the value. */
  range: CommanderRange | null;
};

export type CommanderFaceKind = 'icon' | 'animated-icon' | 'gif' | 'camera' | 'text';

/** What a deck key shows. */
export type CommanderKeyFace = {
  control: CommanderControl;
  page: number;
  kind: CommanderFaceKind;
  label: string;
  /** Key files for the idle and the active state, as hexadecimal text. Empty: none. */
  fileOff: string;
  fileOn: string;
  playback: 'loop' | 'on-press';
  /** Source of a camera face and the time between two stills. */
  sourceId: string;
  refreshMs: number;
  color: number;
};

export type CommanderWidgetKind =
  | 'scenes'
  | 'stream'
  | 'recording'
  | 'director'
  | 'levels'
  | 'power'
  | 'battery'
  | 'link'
  | 'profile';

export type CommanderWidget = {
  kind: CommanderWidgetKind;
  column: number;
  row: number;
  columns: number;
  rows: number;
};

export type CommanderScreenLayout = 'factory' | 'scenes' | 'audio' | 'director' | 'custom';

export type CommanderProfile = {
  id: number;
  name: string;
  /** Given by the device: it grows with every write. 0 for a profile the device does not have. */
  revision: number;
  color: number;
  keyPages: number;
  mappings: CommanderMapping[];
  faces: CommanderKeyFace[];
  layout: CommanderScreenLayout;
  widgets: CommanderWidget[];
};

/** Why the device did not do what it was asked for. */
export type CommanderRefusal =
  /** The profile changed on the device since Studio read it. */
  | 'conflict'
  | 'no-space'
  | 'not-found'
  | 'not-allowed'
  /** A text or a list is over the limit of the device. */
  | 'too-long'
  /** A stream or a recording runs. */
  | 'on-air'
  /** An update runs, or the device has just started. */
  | 'busy'
  /** The signature of a firmware is wrong. */
  | 'bad-signature'
  /** The device no longer takes a firmware this old. */
  | 'too-old'
  /** The shop mode is on. */
  | 'locked'
  /** The device waits for its PIN or pattern. */
  | 'device-locked'
  /** The person left the question for the code of the lock, or nobody answered it. */
  | 'no-code'
  | 'no-connection'
  | 'failed';

/** `decksErased`: only for a reset with the decks, how many of them are empty although it was refused. */
export type CommanderResult<T = void> =
  | { ok: true; value: T }
  | { ok: false; reason: CommanderRefusal; decksErased?: number };

export const sameControl = (left: CommanderControl, right: CommanderControl): boolean =>
  left.moduleUid === right.moduleUid && left.kind === right.kind && left.index === right.index;
