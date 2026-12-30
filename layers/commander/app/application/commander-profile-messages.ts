import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import {
  ActionKind,
  ControlKind,
  type ControlRef,
  Curve,
  FaceKind,
  fitText,
  Gesture,
  LIMITS,
  Playback,
  type Profile,
  ProfileSchema,
  SessionLayout,
  WidgetKind,
} from '@moonbase/commander-protocol';

import type { CommanderControl } from '../models/commander-device.domain';
import type {
  CommanderActionKind,
  CommanderFaceKind,
  CommanderGesture,
  CommanderProfile,
  CommanderRange,
  CommanderScreenLayout,
  CommanderWidgetKind,
} from '../models/commander-profile.domain';
import { uidText } from './commander-messages';

/** The one place where a profile of the device becomes Studio's own type, and back. */

const ACTIONS: Record<CommanderActionKind, ActionKind> = {
  'scene-to-program': ActionKind.SCENE_TO_PROGRAM,
  'scene-to-preview': ActionKind.SCENE_TO_PREVIEW,
  'preview-to-program': ActionKind.PREVIEW_TO_PROGRAM,
  'scene-next': ActionKind.SCENE_NEXT,
  'scene-previous': ActionKind.SCENE_PREVIOUS,
  'director-scene': ActionKind.DIRECTOR_SCENE,
  'orbit-scene': ActionKind.ORBIT_SCENE,
  'camera-to-program': ActionKind.CAMERA_TO_PROGRAM,
  'director-mode-toggle': ActionKind.DIRECTOR_MODE_TOGGLE,
  'director-pause-toggle': ActionKind.DIRECTOR_PAUSE_TOGGLE,
  'director-switch-now': ActionKind.DIRECTOR_SWITCH_NOW,
  'stream-start': ActionKind.STREAM_START,
  'stream-stop': ActionKind.STREAM_STOP,
  'stream-toggle': ActionKind.STREAM_TOGGLE,
  'stream-resume': ActionKind.STREAM_RESUME,
  'recording-start': ActionKind.RECORDING_START,
  'recording-stop': ActionKind.RECORDING_STOP,
  'recording-toggle': ActionKind.RECORDING_TOGGLE,
  'channel-volume': ActionKind.CHANNEL_VOLUME,
  'master-volume': ActionKind.MASTER_VOLUME,
  'overlay-volume': ActionKind.OVERLAY_VOLUME,
  'channel-mute': ActionKind.CHANNEL_MUTE,
  'master-mute': ActionKind.MASTER_MUTE,
  'overlay-mute': ActionKind.OVERLAY_MUTE,
  'channel-solo': ActionKind.CHANNEL_SOLO,
  'channel-pan': ActionKind.CHANNEL_PAN,
  'channel-trim': ActionKind.CHANNEL_TRIM,
  'channel-monitor': ActionKind.CHANNEL_MONITOR,
  'push-to-talk': ActionKind.PUSH_TO_TALK,
  'push-to-mute': ActionKind.PUSH_TO_MUTE,
  'effect-toggle': ActionKind.EFFECT_TOGGLE,
  'effect-parameter': ActionKind.EFFECT_PARAMETER,
  'sound-toggle': ActionKind.SOUND_TOGGLE,
  'video-toggle': ActionKind.VIDEO_TOGGLE,
  'video-restart': ActionKind.VIDEO_RESTART,
  'layer-toggle': ActionKind.LAYER_TOGGLE,
  profile: ActionKind.PROFILE,
  'profile-next': ActionKind.PROFILE_NEXT,
  'key-page': ActionKind.KEY_PAGE,
  'key-page-next': ActionKind.KEY_PAGE_NEXT,
  'encoder-bank-next': ActionKind.ENCODER_BANK_NEXT,
  'session-layout': ActionKind.SESSION_LAYOUT,
  'screen-view': ActionKind.SCREEN_VIEW,
  brightness: ActionKind.BRIGHTNESS,
  'brightness-auto-toggle': ActionKind.BRIGHTNESS_AUTO_TOGGLE,
};

const CONTROLS: Record<CommanderControl['kind'], ControlKind> = {
  key: ControlKind.KEY,
  encoder: ControlKind.ENCODER,
  fader: ControlKind.FADER,
};

const GESTURES: Record<CommanderGesture, Gesture> = {
  press: Gesture.PRESS,
  hold: Gesture.HOLD,
  turn: Gesture.TURN,
  move: Gesture.MOVE,
};

const CURVES: Record<CommanderRange['curve'], Curve> = { linear: Curve.LINEAR, audio: Curve.AUDIO };

const FACES: Record<CommanderFaceKind, FaceKind> = {
  icon: FaceKind.ICON,
  'animated-icon': FaceKind.ANIMATED_ICON,
  gif: FaceKind.GIF,
  camera: FaceKind.CAMERA,
  text: FaceKind.TEXT,
};

const LAYOUTS: Record<CommanderScreenLayout, SessionLayout> = {
  factory: SessionLayout.FACTORY,
  scenes: SessionLayout.SCENES,
  audio: SessionLayout.AUDIO,
  director: SessionLayout.DIRECTOR,
  custom: SessionLayout.CUSTOM,
};

const WIDGETS: Record<CommanderWidgetKind, WidgetKind> = {
  scenes: WidgetKind.SCENES,
  stream: WidgetKind.STREAM,
  recording: WidgetKind.RECORDING,
  director: WidgetKind.DIRECTOR,
  levels: WidgetKind.LEVELS,
  power: WidgetKind.POWER,
  battery: WidgetKind.BATTERY,
  link: WidgetKind.LINK,
  profile: WidgetKind.PROFILE,
};

const reversed = <K extends string, V extends number>(table: Record<K, V>): Map<number, K> =>
  new Map(Object.entries(table).map(([name, value]) => [value as number, name as K]));

const actionOf = reversed(ACTIONS);
const controlOf = reversed(CONTROLS);
const gestureOf = reversed(GESTURES);
const curveOf = reversed(CURVES);
const faceOf = reversed(FACES);
const layoutOf = reversed(LAYOUTS);
const widgetOf = reversed(WIDGETS);

/** A profile Studio cannot show without losing a part of it on the next write. */
export class UnreadableProfileError extends Error {
  constructor(what: string) {
    super(`profile holds an unknown ${what}`);
    this.name = 'UnreadableProfileError';
  }
}

const known = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) {
    throw new UnreadableProfileError(what);
  }
  return value;
};

export const uidBytes = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

const fromRef = (ref: ControlRef | undefined): CommanderControl => {
  const { moduleUid, kind, index } = known(ref, 'control');
  return { moduleUid: uidText(moduleUid), kind: known(controlOf.get(kind), 'control'), index };
};

export const toRef = ({ moduleUid, kind, index }: CommanderControl) => ({
  moduleUid: uidBytes(moduleUid),
  kind: CONTROLS[kind],
  index,
});

export const fromProfile = (profile: Profile): CommanderProfile => ({
  id: profile.id,
  name: profile.name,
  revision: profile.revision,
  color: profile.color,
  keyPages: Math.max(1, profile.keyPages),
  mappings: profile.mappings.map(({ control, page, gesture, action, label, color, holdMs, range }) => ({
    control: fromRef(control),
    page,
    gesture: known(gestureOf.get(gesture), 'gesture'),
    action: {
      kind: known(action && actionOf.get(action.kind), 'action'),
      targetId: action?.targetId ?? '',
      number: action?.number ?? 0,
      parameter: action?.parameter ?? '',
    },
    label,
    color,
    holdMs,
    range: range
      ? { min: range.min, max: range.max, step: range.step, curve: curveOf.get(range.curve) ?? 'linear' }
      : null,
  })),
  faces: profile.faces.map((face) => ({
    control: fromRef(face.control),
    page: face.page,
    kind: known(faceOf.get(face.kind), 'key face'),
    label: face.label,
    fileOff: uidText(face.fileOff),
    fileOn: uidText(face.fileOn),
    playback: face.playback === Playback.ON_PRESS ? 'on-press' : 'loop',
    sourceId: face.sourceId,
    refreshMs: face.refreshMs,
    color: face.color,
  })),
  layout: layoutOf.get(profile.layout) ?? 'factory',
  widgets: profile.widgets.map(({ kind, column, row, columns, rows }) => ({
    kind: known(widgetOf.get(kind), 'widget'),
    column,
    row,
    columns,
    rows,
  })),
});

/** Texts are cut to what the device holds. An identifier that would be cut points nowhere, so it is refused before. */
export const toProfile = (profile: CommanderProfile): Profile =>
  create(ProfileSchema, {
    id: profile.id,
    name: fitText(profile.name, LIMITS.profileName),
    revision: profile.revision,
    color: profile.color,
    keyPages: profile.keyPages,
    mappings: profile.mappings.map(({ control, page, gesture, action, label, color, holdMs, range }) => ({
      control: toRef(control),
      page,
      gesture: GESTURES[gesture],
      action: { ...action, kind: ACTIONS[action.kind] },
      label: fitText(label, LIMITS.label),
      color,
      holdMs,
      range: range ? { ...range, curve: CURVES[range.curve] } : undefined,
    })),
    faces: profile.faces.map((face) => ({
      ...face,
      control: toRef(face.control),
      kind: FACES[face.kind],
      label: fitText(face.label, LIMITS.label),
      fileOff: uidBytes(face.fileOff),
      fileOn: uidBytes(face.fileOn),
      playback: face.playback === 'on-press' ? Playback.ON_PRESS : Playback.LOOP,
    })),
    layout: LAYOUTS[profile.layout],
    widgets: profile.widgets.map((widget) => ({ ...widget, kind: WIDGETS[widget.kind] })),
  });

const bytes = (text: string) => new TextEncoder().encode(text).length;

/** The device refuses a whole profile for one list or identifier over its limit. */
export const profileFits = (profile: CommanderProfile): boolean =>
  profile.mappings.length <= LIMITS.mappings &&
  profile.faces.length <= LIMITS.faces &&
  profile.widgets.length <= LIMITS.widgets &&
  profile.mappings.every(
    ({ action }) => bytes(action.targetId) <= LIMITS.targetId && bytes(action.parameter) <= LIMITS.parameter,
  ) &&
  profile.faces.every(({ sourceId }) => bytes(sourceId) <= LIMITS.sourceId);

export const decodeProfile = (content: Uint8Array): CommanderProfile => fromProfile(fromBinary(ProfileSchema, content));

export const encodeProfile = (profile: CommanderProfile): Uint8Array => toBinary(ProfileSchema, toProfile(profile));
