import type { DirectorDecision } from '../models/bridge/contract.generated';
import type { Project } from '../models/project.domain';
import type { CameraShot } from '../models/studio.domain';
import { evaluatedSceneIds, sceneShot } from './director-bar-view';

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

/** The next scene as the director desk (part K2) computes it, in the words of the monitor. */
export type MonitorNext = {
  sceneId: string;
  name: string | null;
  shot: CameraShot | null;
  wait: { kind: 'in'; ms: number } | { kind: 'short'; missing: number } | { kind: 'resume' };
};

/**
 * Where the picture of the "Next" monitor comes from. Until part K7 (`GET /preview.mjpeg`,
 * feature `scene_preview`) it is always a placeholder; K7 adds the `stream` branch here.
 */
export type NextPreviewSource =
  | { kind: 'stream'; url: string }
  | { kind: 'placeholder'; reason: 'offline' | 'no-scene' | 'needs-newer-bridge' };

export const nextPreviewSource = (input: { connected: boolean; next: MonitorNext | null }): NextPreviewSource => {
  if (!input.connected) {
    return { kind: 'placeholder', reason: 'offline' };
  }
  if (input.next === null) {
    return { kind: 'placeholder', reason: 'no-scene' };
  }
  return { kind: 'placeholder', reason: 'needs-newer-bridge' };
};
