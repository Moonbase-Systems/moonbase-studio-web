import {
  type AudioChannel,
  type AudioTrackPresence,
  channelOwningSource,
  createDefaultAudioChannel,
} from '../models/audio.domain';
import type { ChannelId, SourceId } from '../models/ids.domain';
import type { Project } from '../models/project.domain';
import type { SceneElement } from '../models/scene-element.domain';
import { hasOwnSoundChannel } from '../models/source.domain';

/** The source a layer shows. Text overlays and sound layers have none of their own. */
export const layerSourceId = (element: SceneElement): SourceId | undefined =>
  element.type === 'overlay' || element.type === 'audioVisual' ? undefined : element.sourceId;

/** Whether a layer of any scene shows the source. */
export const sourceHasLayer = (project: Project, sourceId: SourceId): boolean =>
  project.scenes.some((scene) => scene.elements.some((element) => layerSourceId(element) === sourceId));

/** The name the layer gives its strip: the first layer of the source, else the source. */
const stripNameForSource = (project: Project, sourceId: SourceId): string => {
  for (const scene of project.scenes) {
    for (const element of scene.elements) {
      if (layerSourceId(element) === sourceId) {
        return element.name;
      }
    }
  }
  return project.sources.find((item) => item.id === sourceId)?.name ?? 'Video';
};

/**
 * Gives the visual source a channel, heard in the headphones and on Program at 0 dB. Does nothing
 * when it has one, or is neither an MP4 or WebM source nor a web page.
 */
export const addVisualSoundChannel = (
  project: Project,
  sourceId: SourceId,
  newChannelId: () => ChannelId,
): AudioChannel | undefined => {
  const source = project.sources.find((item) => item.id === sourceId);
  if (!source || !hasOwnSoundChannel(source) || channelOwningSource(project.audioMixer.channels, sourceId)) {
    return undefined;
  }
  const channel: AudioChannel = {
    ...createDefaultAudioChannel({
      id: newChannelId(),
      name: stripNameForSource(project, sourceId),
      sourceIds: [sourceId],
    }),
    monitoring: 'monitor-and-output',
  };
  project.audioMixer.channels.push(channel);
  return channel;
};

/**
 * Removes the channel of a visual source, also one whose file just became a GIF. Audio sources and
 * their channels are left alone.
 */
export const removeVisualSoundChannel = (project: Project, sourceId: SourceId): void => {
  if (project.sources.find((item) => item.id === sourceId)?.type === 'audio') {
    return;
  }
  const owner = channelOwningSource(project.audioMixer.channels, sourceId);
  if (owner && owner.sourceIds.length === 1) {
    project.audioMixer.channels = project.audioMixer.channels.filter((item) => item.id !== owner.id);
  }
};

/** Removes the channels of visual sources that no layer shows any more. Settings go with them. */
export const pruneVisualSoundChannels = (project: Project, sourceIds: Iterable<SourceId>): void => {
  for (const sourceId of sourceIds) {
    if (!sourceHasLayer(project, sourceId)) {
      removeVisualSoundChannel(project, sourceId);
    }
  }
};

/** The sources that a scene's layers show. */
export const sourceIdsOfLayers = (elements: readonly SceneElement[]): SourceId[] =>
  elements.flatMap((element) => {
    const sourceId = layerSourceId(element);
    return sourceId ? [sourceId] : [];
  });

export type SoundAfterFile = 'keep' | 'on' | 'off';

/**
 * What the sound of a layer does when a file is picked for its source.
 * - A file without a sound track leaves no channel.
 * - A channel that exists stays, with its settings.
 * - A first file turns the sound on.
 * - A file picked over one that had a track but no channel keeps it off: the operator, or an older
 *   project, left it off. Over a file without a track it turns on, as for a first file.
 */
export const decideSoundAfterFile = (input: {
  hadChannel: boolean;
  hadFile: boolean;
  oldTrack: AudioTrackPresence;
  newTrack: AudioTrackPresence;
}): SoundAfterFile => {
  if (input.newTrack === 'no') {
    return 'off';
  }
  if (input.hadChannel) {
    return 'keep';
  }
  if (!input.hadFile || input.oldTrack === 'no') {
    return 'on';
  }
  return 'keep';
};

export type SoundRowState =
  /** A GIF, WebP, APNG or no file: no sound row. */
  | 'hidden'
  /** The file has no sound track. */
  | 'none'
  /** The file has sound and the channel is off. */
  | 'off'
  /** The channel exists. */
  | 'on';

export const soundRowState = (input: {
  isVideo: boolean;
  hasFile: boolean;
  hasChannel: boolean;
  track: AudioTrackPresence;
}): SoundRowState => {
  if (!input.isVideo || !input.hasFile) {
    return 'hidden';
  }
  if (input.hasChannel) {
    return 'on';
  }
  return input.track === 'no' ? 'none' : 'off';
};

/** A connected Bridge without `visual_audio` leaves the sound of a layer out of Program. */
export const bridgeLacksVisualAudio = (input: { online: boolean; playsVisualAudio: boolean }): boolean =>
  input.online && !input.playsVisualAudio;
