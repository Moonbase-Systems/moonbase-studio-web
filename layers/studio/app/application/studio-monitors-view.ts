import type { DirectorDecision } from '../models/bridge/contract.generated';
import type { Project } from '../models/project.domain';
import type { CameraShot } from '../models/studio.domain';
import { evaluatedSceneIds, sceneShot } from './director-bar-view';
import type { DirectorDeckView } from './director-deck-view';

type MonitorProject = Pick<Project, 'scenes' | 'studio'>;

export type ProgramMonitorView = {
  /** Show `ProgramMonitor`: Bridge has a usable session and serves `/program.mjpeg`. */
  picture: boolean;
  state: 'on-air' | 'off-air' | 'no-picture';
  /** Why there is no picture, `null` with a picture. */
  note: 'offline' | 'not-loaded' | 'no-preview' | null;
  /** `null` without a Program scene. `name` is `null` for a scene this document does not have. */
  scene: { name: string | null; shot: CameraShot | null; outsideDirector: boolean; seconds: number | null } | null;
};

/** The "Program" monitor of the Studio view: what it shows and how it names its state. */
export const programMonitorView = (input: {
  connected: boolean;
  sessionUsable: boolean;
  canPreviewProgram: boolean;
  onAir: boolean;
  programSceneId: string | null;
  decision: DirectorDecision | null;
  project: MonitorProject;
  nowMs: number;
}): ProgramMonitorView => {
  const picture = input.sessionUsable && input.canPreviewProgram;
  const state = input.onAir ? 'on-air' : picture ? 'off-air' : 'no-picture';
  let note: ProgramMonitorView['note'] = null;
  if (!input.connected) {
    note = 'offline';
  } else if (!input.sessionUsable) {
    note = 'not-loaded';
  } else if (!input.canPreviewProgram) {
    note = 'no-preview';
  }

  const id = input.programSceneId;
  if (id === null) {
    return { picture, state, note, scene: null };
  }
  const decided = input.decision?.sceneId === id ? Date.parse(input.decision.at) : Number.NaN;
  return {
    picture,
    state,
    note,
    scene: {
      name: input.project.scenes.find((scene) => scene.id === id)?.name ?? null,
      shot: sceneShot(input.project, id),
      outsideDirector: !evaluatedSceneIds(input.project).includes(id),
      seconds: Number.isFinite(decided) ? Math.max(0, Math.floor((input.nowMs - decided) / 1000)) : null,
    },
  };
};

/** The next scene as the director announced it, in the words of the monitor. */
export type MonitorNext = {
  sceneId: string;
  name: string | null;
  shot: CameraShot | null;
  wait: { kind: 'in'; ms: number } | { kind: 'announced' } | { kind: 'resume' } | { kind: 'manual' };
};

/**
 * Where the picture of the "Next" monitor comes from: the scene preview of Bridge
 * (`GET /preview.mjpeg`, feature `scene_preview`) or a placeholder that says why there is none.
 * `idle` needs no words: there is nothing to show right now.
 */
export type NextPreviewSource =
  | { kind: 'stream'; url: string }
  | { kind: 'placeholder'; reason: 'offline' | 'no-scene' | 'needs-newer-bridge' | 'idle' };

export const nextPreviewSource = (input: {
  connected: boolean;
  sessionUsable: boolean;
  canPreviewScene: boolean;
  /** The monitors are seen (`useMonitorPlaying`). */
  playing: boolean;
  next: MonitorNext | null;
  /** The scene Bridge was last told to draw. */
  toldSceneId: string | null;
  programSceneId: string | null;
  streamUrl: string;
}): NextPreviewSource => {
  if (!input.connected) {
    return { kind: 'placeholder', reason: 'offline' };
  }
  if (input.next === null) {
    return { kind: 'placeholder', reason: 'no-scene' };
  }
  if (!input.canPreviewScene) {
    return { kind: 'placeholder', reason: 'needs-newer-bridge' };
  }
  // Bridge does not draw the Program scene again, and keeping the last picture would mislead.
  if (!input.sessionUsable || !input.playing || input.next.sceneId === input.programSceneId) {
    return { kind: 'placeholder', reason: 'idle' };
  }
  // Until Bridge is told, the stream would carry another scene and be opened again a moment later.
  if (input.toldSceneId !== input.next.sceneId) {
    return { kind: 'placeholder', reason: 'idle' };
  }
  return { kind: 'stream', url: input.streamUrl };
};

/**
 * Turns the desk's "Next" into the words of the "Next" monitor. An announcement with a time counts down, a paused
 * auto waits for resume, in manual nothing comes by itself.
 */
export const monitorNextOf = (deck: Pick<DirectorDeckView, 'next' | 'note' | 'countdownMs'>): MonitorNext | null => {
  const next = deck.next;
  if (next === null) {
    return null;
  }
  const base = { sceneId: next.sceneId, name: next.name || null, shot: next.shot };
  if (deck.note === 'manual') {
    return { ...base, wait: { kind: 'manual' } };
  }
  if (deck.note === 'paused') {
    return { ...base, wait: { kind: 'resume' } };
  }
  return { ...base, wait: deck.countdownMs === null ? { kind: 'announced' } : { kind: 'in', ms: deck.countdownMs } };
};
