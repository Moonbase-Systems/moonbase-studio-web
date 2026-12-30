import {
  type AudioChannel,
  createDefaultAudioChannel,
  createDefaultAudioMixer,
} from '../../../studio/app/models/audio.domain';
import { createOverlaySound } from '../../../studio/app/models/overlay-sound.domain';
import type { Project } from '../../../studio/app/models/project.domain';
import type { Scene } from '../../../studio/app/models/scene.domain';
import type { Source } from '../../../studio/app/models/source.domain';
import { createValidProject } from '../../../studio/app/test-utils/project-fixtures';
import type { CommanderFacts } from '../models/commander-live.domain';
import type { CommanderAction, CommanderActionKind } from '../models/commander-profile.domain';

const scene = (id: string, name: string, sources: string[]): Scene => ({
  ...createValidProject().scenes[0]!,
  id,
  name,
  elements: sources.map(
    (sourceId) =>
      ({
        id: `${id}-${sourceId}`,
        name: sourceId,
        type: 'camera',
        sourceId,
        visibility: true,
      }) as Scene['elements'][number],
  ),
});

const channel = (id: string, changes: Partial<AudioChannel> = {}): AudioChannel => ({
  ...createDefaultAudioChannel({ id, name: id }),
  ...changes,
});

/** Three scenes, two cameras, two channels, a film and an overlay sound. */
export const commanderProject = (): Project => ({
  ...createValidProject(),
  sources: [
    { id: 'cam-1', name: 'Left', type: 'camera' },
    { id: 'cam-2', name: 'Right', type: 'camera' },
    { id: 'film', name: 'Intro', type: 'video' },
  ] as Source[],
  scenes: [
    scene('wide', 'Wide', ['cam-1', 'cam-2']),
    scene('left', 'Left', ['cam-1']),
    scene('film-scene', 'Film', ['film']),
  ],
  audioMixer: {
    ...createDefaultAudioMixer(),
    channels: [channel('mic'), channel('music', { faderDb: -12, muted: true })],
    overlay: {
      ...createDefaultAudioMixer().overlay,
      sounds: [createOverlaySound({ id: 'jingle', name: 'Jingle', assetId: 'asset' })],
    },
  },
});

export const commanderFacts = (changes: Partial<CommanderFacts> = {}): CommanderFacts => ({
  project: commanderProject(),
  previewSceneId: 'left',
  programSceneId: 'wide',
  canSetProgram: true,
  stream: { state: 'idle', canStart: true, canStop: false, canResume: false, since: null },
  recording: { state: 'idle', canStart: true, canStop: false, since: null },
  rehearsal: false,
  director: {
    available: true,
    mode: 'manual',
    paused: false,
    canPause: true,
    nextSceneId: null,
    countdownMs: 0,
    reason: '',
  },
  playingSoundIds: new Set(),
  playingFilmIds: new Set(),
  theme: 'dark',
  ...changes,
});

export const action = (kind: CommanderActionKind, changes: Partial<CommanderAction> = {}): CommanderAction => ({
  kind,
  targetId: '',
  number: 0,
  parameter: '',
  ...changes,
});
