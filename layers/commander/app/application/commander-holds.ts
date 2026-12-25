import type { AudioMixer } from '../../../studio/app/models/audio.domain';
import type { Project } from '../../../studio/app/models/project.domain';
import type { CommanderStrip, CommanderStripChange } from '../models/commander-live.domain';

/** Values a hand moves now. The mixer plays them already, the document gets them when the hand lets go. */
export type CommanderHolds = ReadonlyMap<string, { strip: CommanderStrip; change: CommanderStripChange }>;

export const NO_HOLDS: CommanderHolds = new Map();

export const stripKey = (strip: CommanderStrip): string =>
  strip.kind === 'channel' ? `channel/${strip.id}` : strip.kind;

export const holdValue = (
  holds: CommanderHolds,
  strip: CommanderStrip,
  change: CommanderStripChange,
): CommanderHolds => {
  const key = stripKey(strip);
  return new Map(holds).set(key, { strip, change: { ...holds.get(key)?.change, ...change } });
};

/** The document as it sounds: with the values that wait for the hand. */
export const projectWithHolds = (project: Project, holds: CommanderHolds): Project => {
  if (holds.size === 0) {
    return project;
  }
  const { channels, master, overlay } = project.audioMixer;
  const audioMixer: AudioMixer = {
    ...project.audioMixer,
    channels: channels.map((channel) => ({ ...channel, ...holds.get(`channel/${channel.id}`)?.change })),
    master: { ...master, ...holds.get('master')?.change },
    overlay: { ...overlay, ...holds.get('overlay')?.change },
  };
  return { ...project, audioMixer };
};
