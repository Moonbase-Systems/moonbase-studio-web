import type { Project } from '../../../studio/app/models/project.domain';

/** The state of Studio and Bridge that the controls show and that decides what an action may do. */
export type CommanderFacts = {
  /** The document, with the values a hand is moving right now. */
  project: Project | null;
  /** The scene open in the editor: the preview. */
  previewSceneId: string | null;
  programSceneId: string | null;
  /** Bridge runs this document, so a scene can go to Program. */
  canSetProgram: boolean;
  stream: CommanderOutput & { canResume: boolean };
  recording: CommanderOutput;
  /** The two above are the rehearsal of a tour. The device must not take them for a real output. */
  rehearsal: boolean;
  director: {
    available: boolean;
    mode: 'auto' | 'manual';
    paused: boolean;
    canPause: boolean;
    /** The scene the director would take next, when a cut to it is possible. */
    nextSceneId: string | null;
    countdownMs: number;
    /** Why the next scene comes, in the language of Studio. Empty without one. */
    reason: string;
  };
  /** Overlay sounds that play now. */
  playingSoundIds: ReadonlySet<string>;
  /** Films that play now, by source. */
  playingFilmIds: ReadonlySet<string>;
  theme: 'dark' | 'light';
};

export type CommanderOutput = {
  state: 'idle' | 'starting' | 'live' | 'stopping' | 'error';
  canStart: boolean;
  canStop: boolean;
  /** Since when it is live, in ms of the clock. */
  since: number | null;
};

/** A strip of the mixer whose value a hand can move. */
export type CommanderStrip = { kind: 'channel'; id: string } | { kind: 'master' } | { kind: 'overlay' };

export type CommanderStripChange = Partial<{
  /** dB. The master has `volume` in its place. */
  faderDb: number;
  /** Linear, 0 to 1. The master only. */
  volume: number;
  trimDb: number;
  pan: number;
  muted: boolean;
}>;

/** What an action wants Studio to do. */
export type CommanderCommand =
  | { type: 'program'; sceneId: string }
  | { type: 'preview'; sceneId: string }
  | { type: 'director-mode'; mode: 'auto' | 'manual' }
  | { type: 'director-pause' }
  | { type: 'stream'; command: 'start' | 'stop' | 'resume' }
  | { type: 'recording'; command: 'start' | 'stop' }
  /** `moving`: more values follow, so the document waits for the last one. */
  | { type: 'strip'; strip: CommanderStrip; change: CommanderStripChange; moving: boolean }
  | { type: 'solo'; channelId: string; solo: boolean }
  | { type: 'monitor'; channelId: string; on: boolean }
  | { type: 'effect-enabled'; effectId: string; enabled: boolean }
  | { type: 'effect-parameter'; effectId: string; parameter: string; value: number; moving: boolean }
  | { type: 'sound'; soundId: string; play: boolean }
  | { type: 'film'; sourceId: string; action: 'play' | 'pause' | 'restart' }
  | { type: 'layer'; sceneId: string; layerId: string; visible: boolean };

/** What a hand does to an action. */
export type CommanderInput =
  | { type: 'press' }
  | { type: 'release' }
  /** Steps of an encoder. */
  | { type: 'steps'; steps: number }
  /** Place of a fader, 0 to 1. */
  | { type: 'position'; position: number };

/** What a control shows for its action. */
export type CommanderShown = {
  state: 'idle' | 'active' | 'disabled' | 'warning' | 'waiting';
  /** The scene or the camera of this control is on Program. */
  onProgram: boolean;
  /** 0 to 1, for an action with a value. */
  value: number | null;
  /** The value sits in the middle at rest: pan and trim. */
  centered: boolean;
  muted: boolean;
  text: string;
};

/** Where Studio does what the Commander asks for. */
export type CommanderStudio = {
  facts(): CommanderFacts;
  run(command: CommanderCommand): void;
  /** Everything between the two is one step of undo. */
  beginGesture(): void;
  endGesture(): void;
};
