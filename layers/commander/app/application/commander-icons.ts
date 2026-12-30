import type { CommanderKeyFile } from '../models/commander-picture.domain';
import type { CommanderActionKind, CommanderKeyFace } from '../models/commander-profile.domain';

/** Icons of Material Design Icons for the idle and the active state of a key. */
export const KEY_ICONS = {
  'mic-mute': ['microphone', 'microphone-off'],
  'mic-live': ['microphone-off', 'microphone'],
  'sound-mute': ['volume-high', 'volume-off'],
  headphones: ['headphones-off', 'headphones'],
  solo: ['alpha-s-circle-outline', 'alpha-s-circle'],
  camera: ['video-outline', 'video'],
  scene: ['view-dashboard-outline', 'view-dashboard'],
  next: ['skip-next', 'skip-next'],
  previous: ['skip-previous', 'skip-previous'],
  cut: ['swap-horizontal', 'swap-horizontal-bold'],
  auto: ['robot-outline', 'robot'],
  pause: ['pause', 'play'],
  play: ['play', 'pause'],
  live: ['broadcast-off', 'broadcast'],
  stop: ['stop', 'stop'],
  resume: ['play-circle-outline', 'play-circle'],
  record: ['record-circle-outline', 'record-circle'],
  music: ['music-note-outline', 'music-note'],
  film: ['movie-open-outline', 'movie-open-play'],
  restart: ['restart', 'restart'],
  layer: ['layers-off', 'layers'],
  effect: ['tune-variant', 'tune'],
  profile: ['account-box-multiple-outline', 'account-box-multiple'],
  page: ['page-next-outline', 'page-next'],
  knob: ['knob', 'knob'],
  screen: ['monitor-dashboard', 'monitor-dashboard'],
  brightness: ['brightness-6', 'brightness-6'],
  star: ['star-outline', 'star'],
  heart: ['heart-outline', 'heart'],
  bell: ['bell-outline', 'bell'],
  chat: ['chat-outline', 'chat'],
  timer: ['timer-outline', 'timer'],
  flag: ['flag-outline', 'flag'],
  light: ['lightbulb-outline', 'lightbulb-on'],
  game: ['gamepad-variant-outline', 'gamepad-variant'],
  slides: ['presentation', 'presentation-play'],
  image: ['image-outline', 'image'],
  web: ['web', 'web'],
  phone: ['phone-off', 'phone'],
  person: ['account-outline', 'account'],
  break: ['coffee-outline', 'coffee'],
  lock: ['lock-open-variant-outline', 'lock'],
  eye: ['eye-off-outline', 'eye'],
} as const satisfies Record<string, readonly [string, string]>;

export type KeyIconId = keyof typeof KEY_ICONS;

/**
 * The icon Studio proposes for an action. Actions with a target of the person (a scene, a camera, a
 * sound) keep the text: its name says more than an icon that is the same on every such key.
 */
const ACTION_ICONS: Partial<Record<CommanderActionKind, KeyIconId>> = {
  'preview-to-program': 'cut',
  'scene-next': 'next',
  'scene-previous': 'previous',
  'director-mode-toggle': 'auto',
  'director-pause-toggle': 'pause',
  'director-switch-now': 'cut',
  'stream-toggle': 'live',
  'stream-start': 'live',
  'stream-stop': 'stop',
  'stream-resume': 'resume',
  'recording-toggle': 'record',
  'recording-start': 'record',
  'recording-stop': 'stop',
  'channel-mute': 'mic-mute',
  'master-mute': 'sound-mute',
  'overlay-mute': 'sound-mute',
  'channel-solo': 'solo',
  'channel-monitor': 'headphones',
  'push-to-talk': 'mic-live',
  'push-to-mute': 'mic-mute',
  'effect-toggle': 'effect',
  'video-toggle': 'film',
  'video-restart': 'restart',
  'layer-toggle': 'layer',
  'profile-next': 'profile',
  'key-page-next': 'page',
  'encoder-bank-next': 'knob',
  'session-layout': 'screen',
  'screen-view': 'screen',
  brightness: 'brightness',
  'brightness-auto-toggle': 'brightness',
};

export const iconOfAction = (kind: CommanderActionKind): KeyIconId | null => ACTION_ICONS[kind] ?? null;

const PREFIX = 'icon:';

/** The name of the file says which icon it holds, so any computer can read it back from the device. */
export const iconFileName = (icon: KeyIconId, state: 'off' | 'on'): string => `${PREFIX}${icon}:${state}`;

export const isIconFace = ({ kind }: Pick<CommanderKeyFace, 'kind'>): boolean =>
  kind === 'icon' || kind === 'animated-icon';

/** The icon in a file, `null` for a picture of the person. */
export const iconOfFile = (file: Pick<CommanderKeyFile, 'name'> | null | undefined): KeyIconId | null => {
  const [prefix, icon = ''] = file?.name.split(':') ?? [];
  return `${prefix}:` === PREFIX && icon in KEY_ICONS ? (icon as KeyIconId) : null;
};
