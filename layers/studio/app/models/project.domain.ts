import type { Asset } from './asset.domain';
import type { AudioMixer } from './audio.domain';
import { createDefaultAudioMixer } from './audio.domain';
import { type CaptureSettings, DEFAULT_CAPTURE_FRAME_RATE } from './capture-rate.domain';
import type { ElementEffectPreset } from './effects/effect-preset.domain';
import type { ProjectHistory } from './history.domain';
import { createEmptyHistory } from './history.domain';
import type { ProjectId } from './ids.domain';
import { createDefaultOutputProfile, type OutputProfile } from './output-profile.domain';
import type { PreviewFrameRateSetting } from './preview-rate.domain';
import { createEmptyScene, type Scene } from './scene.domain';
import type { Source } from './source.domain';
import type { StreamAudioSettings, StreamDestination, StreamVideoSettings } from './stream-output.domain';
import type { DirectorSettings, VirtualStudio } from './studio.domain';
import type { Transition } from './transition.domain';

export type ProjectType = 'podcast' | 'gaming' | 'broadcast' | 'general';

/** Color metadata for the frame. Width, height and frame rate live on `OutputProfile`. */
export type ProjectVideoSettings = {
  colorSpace?: string;
};

export type ProjectAudioSettings = {
  sampleRate: number;
  channels: number;
  /** Bridge `audio_output` id for the monitor. Absent means the system output. */
  monitorDeviceId?: string;
};

/** Where and how Bridge publishes the program (FR-02). Not the output frame. */
export type ProjectOutputSettings = {
  profile?: string;
  /** RTMP target. Absent until the operator sets one. */
  destination?: StreamDestination;
  /** Absent means `DEFAULT_STREAM_VIDEO`. */
  video?: StreamVideoSettings;
  /** Absent means `DEFAULT_STREAM_AUDIO`. */
  audio?: StreamAudioSettings;
};

export type ProjectPreferences = {
  defaultSceneName?: string;
};

export type ProjectSettings = {
  video: ProjectVideoSettings;
  /** The project's single output frame. */
  outputProfile: OutputProfile;
  /** How fast cameras and screens are asked to capture. Not the program frame rate. */
  capture: CaptureSettings;
  /** Bridge editor preview. `null` follows the program and stays at most 30. */
  preview: { frameRate: PreviewFrameRateSetting };
  audio: ProjectAudioSettings;
  output: ProjectOutputSettings;
  preferences: ProjectPreferences;
  /** Absent means no director plugin and no stored values. */
  director?: DirectorSettings;
};

export type ProjectMetadata = {
  createdAt: string;
  updatedAt: string;
  description?: string;
};

export type Project = {
  id: ProjectId;
  name: string;
  type: ProjectType;
  settings: ProjectSettings;
  scenes: Scene[];
  sources: Source[];
  assets: Asset[];
  audioMixer: AudioMixer;
  transitions: Transition[];
  /** Format 5. Absent until the operator adds the first studio item. */
  studio?: VirtualStudio;
  /** Saved effect sets of layers. Absent until the operator saves one. Bridge does not read them. */
  effectPresets?: ElementEffectPreset[];
  /** Session-only; omit from ProjectFile. */
  history: ProjectHistory;
  metadata: ProjectMetadata;
};

export type ProjectMeta = {
  id: ProjectId;
  name: string;
  type: ProjectType;
  updatedAt: string;
};

/** Persistable document — history always stripped. */
export type ProjectFile = {
  formatVersion: 6;
  project: Omit<Project, 'history'>;
};

export const createDefaultProjectSettings = (): ProjectSettings => ({
  video: {},
  outputProfile: createDefaultOutputProfile(crypto.randomUUID()),
  capture: { frameRate: DEFAULT_CAPTURE_FRAME_RATE },
  preview: { frameRate: null },
  audio: { sampleRate: 48000, channels: 2 },
  output: {},
  preferences: {},
});

export const createEmptyProject = (input: {
  id: ProjectId;
  name: string;
  type: ProjectType;
  /** When set, project starts with one empty scene (tests / fixtures). */
  sceneId?: string;
}): Project => {
  const now = new Date().toISOString();
  return {
    id: input.id,
    name: input.name,
    type: input.type,
    settings: createDefaultProjectSettings(),
    scenes: input.sceneId ? [createEmptyScene({ id: input.sceneId, name: 'Scene 1' })] : [],
    sources: [],
    assets: [],
    audioMixer: createDefaultAudioMixer(),
    transitions: [],
    history: createEmptyHistory(),
    metadata: { createdAt: now, updatedAt: now },
  };
};
