import type { AudioEffect } from './audio-effect.domain';
import type { AudioUserPreset } from './audio-preset.domain';
import type { ChannelId, EffectId, SourceId } from './ids.domain';
import type { OverlayBus } from './overlay-sound.domain';
import { createDefaultOverlayBus } from './overlay-sound.domain';
import type { SceneElement } from './scene-element.domain';
import { hasOwnSoundChannel, type Source } from './source.domain';

export type { AudioEffect } from './audio-effect.domain';

/** Whether a media file has a sound track. `unknown` is treated as having one. */
export type AudioTrackPresence = 'yes' | 'no' | 'unknown';

export type AudioMonitoringMode = 'off' | 'monitor' | 'monitor-and-output';

export type AudioMaster = {
  volume: number;
  muted: boolean;
  effects: AudioEffect[];
};

export type AudioFilter = {
  id: EffectId;
  type: string;
  enabled: boolean;
  parameters: Record<string, unknown>;
};

/** Pre-fader trim. Independent of the channel fader. */
export const TRIM_DB_MIN = -24;
export const TRIM_DB_MAX = 24;

/** Channel fader. Unity is 0 dB. The floor is silence for a closed fader, not mute. */
export const FADER_DB_MIN = -60;
export const FADER_DB_MAX = 12;

/** Lip-sync nudge. One second either way is enough to line a voice up with a picture. */
export const SYNC_OFFSET_MS_MIN = -1000;
export const SYNC_OFFSET_MS_MAX = 1000;

export const LEVEL_FLOOR_DB = -60;

export type AudioChannel = {
  id: ChannelId;
  name: string;
  sourceIds: SourceId[];
  trimDb: number;
  faderDb: number;
  pan: number;
  muted: boolean;
  solo: boolean;
  monitoring: AudioMonitoringMode;
  /** Stored for a later delay stage. The browser graph does not apply it yet. */
  syncOffsetMs: number;
  /** Heard on every scene. A scene layer for the same source reuses this channel. */
  global: boolean;
  filters: AudioFilter[];
  effects: AudioEffect[];
};

export type AudioMixer = {
  master: AudioMaster;
  channels: AudioChannel[];
  presets: AudioUserPreset[];
  overlay: OverlayBus;
};

export const createDefaultAudioChannel = (input: {
  id: ChannelId;
  name: string;
  sourceIds?: SourceId[];
}): AudioChannel => ({
  id: input.id,
  name: input.name,
  sourceIds: input.sourceIds ? [...input.sourceIds] : [],
  trimDb: 0,
  faderDb: 0,
  pan: 0,
  muted: false,
  solo: false,
  monitoring: 'off',
  syncOffsetMs: 0,
  filters: [],
  global: false,
  effects: [],
});

export const createDefaultAudioMixer = (): AudioMixer => ({
  master: { volume: 1, muted: false, effects: [] },
  channels: [],
  presets: [],
  overlay: createDefaultOverlayBus(),
});

export const dbToGain = (db: number): number => 10 ** (db / 20);

export const amplitudeToDb = (amplitude: number): number => {
  if (!(amplitude > 0)) {
    return LEVEL_FLOOR_DB;
  }
  return Math.max(LEVEL_FLOOR_DB, 20 * Math.log10(amplitude));
};

/** Maps a legacy linear fader (0…1, unity at 1) onto faderDb. */
export const volumeToFaderDb = (volume: number): number => {
  if (!(volume > 0)) {
    return FADER_DB_MIN;
  }
  const db = 20 * Math.log10(volume);
  const clamped = Math.min(FADER_DB_MAX, Math.max(FADER_DB_MIN, db));
  return Math.round(clamped * 100) / 100;
};

export const normalizeLevelDb = (db: number): number => {
  const clamped = Math.min(0, Math.max(LEVEL_FLOOR_DB, db));
  return (clamped - LEVEL_FLOOR_DB) / -LEVEL_FLOOR_DB;
};

export const measureTimeDomain = (samples: ArrayLike<number>): { rmsDb: number; peakDb: number } => {
  const length = samples.length;
  if (length === 0) {
    return { rmsDb: LEVEL_FLOOR_DB, peakDb: LEVEL_FLOOR_DB };
  }
  let sum = 0;
  let peak = 0;
  for (let index = 0; index < length; index += 1) {
    const sample = samples[index] ?? 0;
    const abs = Math.abs(sample);
    if (abs > peak) {
      peak = abs;
    }
    sum += sample * sample;
  }
  return {
    rmsDb: amplitudeToDb(Math.sqrt(sum / length)),
    peakDb: amplitudeToDb(peak),
  };
};

export const channelOwningSource = (channels: readonly AudioChannel[], sourceId: SourceId): AudioChannel | undefined =>
  channels.find((channel) => channel.sourceIds.includes(sourceId));

/** A global channel stays in the mix when the active scene has no layer for it. */
export const channelAudibleInScene = (
  channel: Pick<AudioChannel, 'id' | 'global'>,
  enabledChannelIds: ReadonlySet<string>,
): boolean => channel.global || enabledChannelIds.has(channel.id);

/**
 * The channels a scene lets through, besides the global ones: those of a visible sound layer, and
 * those of a visual source (an MP4 or WebM layer, or a web page) that a visible layer of the scene shows. Bridge
 * uses the same rule for Program.
 */
export const enabledChannelIdsInScene = (
  scene: { elements: readonly SceneElement[] } | undefined,
  channels: readonly Pick<AudioChannel, 'id' | 'sourceIds'>[],
  sources: readonly Source[],
): Set<string> => {
  const enabled = new Set<string>();
  const visualChannelOf = new Map<string, string>();
  // Documents built by hand (and older tests) may lack `sourceIds` or `sources`: nothing is visual then.
  for (const channel of sources ? channels : []) {
    for (const sourceId of channel.sourceIds ?? []) {
      const source = sources.find((item) => item.id === sourceId);
      if (source && hasOwnSoundChannel(source)) {
        visualChannelOf.set(sourceId, channel.id);
      }
    }
  }
  for (const element of scene?.elements ?? []) {
    if (!element.visibility) {
      continue;
    }
    if (element.type === 'audioVisual') {
      enabled.add(element.channelId);
    } else if (element.type !== 'overlay') {
      const channelId = visualChannelOf.get(element.sourceId);
      if (channelId !== undefined) {
        enabled.add(channelId);
      }
    }
  }
  return enabled;
};

/** The channel that carries the sound of a visual source, if the operator turned it on. */
export const visualSoundChannel = (
  channels: readonly AudioChannel[],
  source: Source | undefined,
): AudioChannel | undefined =>
  source && hasOwnSoundChannel(source) ? channelOwningSource(channels, source.id) : undefined;
