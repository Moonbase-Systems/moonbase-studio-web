import type { DirectorMode, DirectorStatePayload } from '../models/bridge/contract.generated';
import type { Project } from '../models/project.domain';
import { type CameraShot, directorSettingsOf, sceneDrawnSourceIds } from '../models/studio.domain';
import { type BridgeConnectionState, isBridgeSessionUsable } from './bridge-connection';
import { directorSceneRows } from './studio-plan-view';

export const INITIAL_DIRECTOR_STATE: DirectorStatePayload = {
  mode: 'manual',
  failed: false,
  paused: false,
  decision: null,
  signals: [],
  scores: [],
};

/** Rules Bridge scores with today, in the order the options list them. */
export const DIRECTOR_RULES = ['speaker', 'shot', 'occlusion', 'face', 'priority'] as const;
export type DirectorRuleId = (typeof DIRECTOR_RULES)[number];

export type DirectorAvailability =
  | 'offline'
  | 'incompatible'
  | 'no-director'
  | 'not-loaded'
  | 'other-project'
  | 'ready';

export type DirectorStatus = Exclude<DirectorAvailability, 'ready'> | 'failed' | 'no-scenes' | DirectorMode;

export type DirectorReason =
  | { key: 'speaker'; person: string; camera: string | null }
  | { key: 'speakerMany' }
  | { key: 'silenceWide' }
  | { key: 'score' }
  | { key: 'operator' }
  /** The operator picked this scene while the director is in `auto`; it may change it later. */
  | { key: 'operatorPick' }
  /** The operator's scene is not one the director evaluates, so it waits. */
  | { key: 'paused' }
  /** Paused with a director scene on Program: the operator paused auto (part K6) or enabled the scene while paused. */
  | { key: 'pausedHold' }
  | { key: 'cameraOccluded'; camera: string }
  | { key: 'faceMissing'; camera: string }
  | { key: 'unknown' }
  | { key: 'none' };

export type DirectorPersonRow = {
  personId: string;
  name: string;
  /** 'speaking' | 'silent' from `speaking`; 'no-microphone' without a plan microphone; 'no-signal' with a microphone but no signal. */
  state: 'speaking' | 'silent' | 'no-microphone' | 'no-signal';
  /** 0..10 lit segments from `audio_level`, `0` without it. */
  lit: number;
};

export type DirectorCameraRow = {
  cameraId: string;
  name: string;
  /** From `occluded`; `null` without that signal (the lens check is off). */
  state: 'occluded' | 'clear' | null;
  /** From `face_visible`; `null` without that signal (no package, or not a close or medium camera). */
  face: 'visible' | 'missing' | null;
};

export type DirectorScoreRow = {
  sceneId: string;
  name: string;
  score: number;
  lit: number;
  onProgram: boolean;
  contributions: { rule: string; value: number }[];
};

export type DirectorBarView = {
  status: DirectorStatus;
  canSetMode: { auto: boolean; manual: boolean };
  /** `auto`, but the director waits for the operator (`director.state.paused`). */
  paused: boolean;
  /** "Back to auto" has something to do. */
  canResume: boolean;
  program: {
    sceneId: string;
    name: string | null;
    shot: CameraShot | null;
    seconds: number | null;
    onAir: boolean;
  } | null;
  reason: DirectorReason | null;
  people: DirectorPersonRow[];
  cameras: DirectorCameraRow[];
  scores: DirectorScoreRow[];
  limits: { minShotMs: number; switchMargin: number };
};

type DirectorProject = Pick<Project, 'scenes' | 'studio' | 'settings'>;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

export const directorAvailability = (bridge: BridgeConnectionState, projectId: string | null): DirectorAvailability => {
  if (bridge.status === 'incompatible') {
    return 'incompatible';
  }
  if (bridge.status !== 'connected') {
    return 'offline';
  }
  if (!bridge.hello.capabilities.features.includes('director')) {
    return 'no-director';
  }
  if (!isBridgeSessionUsable(bridge)) {
    return 'not-loaded';
  }
  return bridge.session?.projectId === projectId ? 'ready' : 'other-project';
};

/** One shot type when every studio camera the scene draws has it, otherwise `null`. */
export const sceneShot = (project: Pick<Project, 'scenes' | 'studio'>, sceneId: string): CameraShot | null => {
  const scene = project.scenes.find((item) => item.id === sceneId);
  if (!scene || !project.studio) {
    return null;
  }
  const drawn = sceneDrawnSourceIds(scene);
  const shots = new Set(project.studio.cameras.filter((camera) => drawn.has(camera.sourceId)).map((c) => c.shot));
  return shots.size === 1 ? [...shots][0]! : null;
};

/** Scenes the director evaluates: enabled and drawing a studio camera (same rule as Bridge). */
export const evaluatedSceneIds = (project: Pick<Project, 'scenes' | 'studio'>): string[] =>
  directorSceneRows(project)
    .filter((row) => row.enabled && row.hasCameras)
    .map((row) => row.sceneId);

const reasonOf = (state: DirectorStatePayload, project: DirectorProject): DirectorReason => {
  const decision = state.decision;
  if (!decision) {
    return { key: 'none' };
  }
  const { code, personId, cameraId } = decision.reason;
  const cameras = project.studio?.cameras ?? [];
  const camera = cameras.find((item) => item.id === cameraId) ?? null;
  switch (code) {
    case 'speaker': {
      const person = project.studio?.people.find((item) => item.id === personId);
      return person ? { key: 'speaker', person: person.name, camera: camera?.name ?? null } : { key: 'speakerMany' };
    }
    case 'silence_wide':
      return { key: 'silenceWide' };
    case 'score':
      return { key: 'score' };
    case 'operator':
      if (state.mode !== 'auto') {
        return { key: 'operator' };
      }
      if (state.paused !== true) {
        return { key: 'operatorPick' };
      }
      return { key: evaluatedSceneIds(project).includes(decision.sceneId) ? 'pausedHold' : 'paused' };
    case 'camera_occluded':
      return camera ? { key: 'cameraOccluded', camera: camera.name } : { key: 'unknown' };
    case 'face_missing':
      return camera ? { key: 'faceMissing', camera: camera.name } : { key: 'unknown' };
    default:
      return { key: 'unknown' };
  }
};

const peopleOf = (state: DirectorStatePayload, project: DirectorProject): DirectorPersonRow[] => {
  const studio = project.studio;
  if (!studio) {
    return [];
  }
  return studio.people.map((person) => {
    const own = state.signals.filter((signal) => signal.subject.type === 'person' && signal.subject.id === person.id);
    const speaking = own.find((signal) => signal.kind === 'speaking');
    const level = own.find((signal) => signal.kind === 'audio_level');
    const hasMicrophone = studio.microphones.some((microphone) => microphone.personId === person.id);
    let rowState: DirectorPersonRow['state'] = 'no-signal';
    if (!hasMicrophone) {
      rowState = 'no-microphone';
    } else if (speaking) {
      rowState = speaking.value >= 0.5 ? 'speaking' : 'silent';
    }
    return {
      personId: person.id,
      name: person.name,
      state: rowState,
      lit: level ? Math.round(clamp01(level.value) * 10) : 0,
    };
  });
};

/** Studio cameras with an `occluded` or a `face_visible` signal, in plan order. Cameras without one are not listed (manual mode, no frames). */
const camerasOf = (state: DirectorStatePayload, project: DirectorProject): DirectorCameraRow[] =>
  (project.studio?.cameras ?? []).flatMap((camera) => {
    const signalOf = (kind: string) =>
      state.signals.find(
        (item) => item.kind === kind && item.subject.type === 'camera' && item.subject.id === camera.id,
      );
    const occluded = signalOf('occluded');
    const face = signalOf('face_visible');
    return occluded || face
      ? [
          {
            cameraId: camera.id,
            name: camera.name,
            state: occluded ? (occluded.value >= 0.5 ? ('occluded' as const) : ('clear' as const)) : null,
            face: face ? (face.value >= 0.5 ? ('visible' as const) : ('missing' as const)) : null,
          },
        ]
      : [];
  });

/** Ids of the cameras the director sees covered now. */
export const occludedCameraIds = (state: DirectorStatePayload | null): Set<string> =>
  new Set(
    (state?.signals ?? [])
      .filter((item) => item.kind === 'occluded' && item.subject.type === 'camera' && item.value >= 0.5)
      .map((item) => item.subject.id),
  );

export const directorBarView = (input: {
  availability: DirectorAvailability;
  state: DirectorStatePayload | null;
  project: DirectorProject;
  programSceneId: string | null;
  onAir: boolean;
  nowMs: number;
}): DirectorBarView => {
  const { availability, project, programSceneId, onAir, nowMs } = input;
  const state = input.state ?? INITIAL_DIRECTOR_STATE;
  const settings = directorSettingsOf(project);
  const limits = { minShotMs: settings.minShotMs, switchMargin: settings.switchMargin };

  let status: DirectorStatus;
  if (availability !== 'ready') {
    status = availability;
  } else if (state.failed === true) {
    status = 'failed';
  } else if (evaluatedSceneIds(project).length === 0) {
    status = 'no-scenes';
  } else {
    status = state.mode;
  }

  const unavailable = availability !== 'ready';
  const canSetMode = {
    auto: status === 'manual',
    manual: status === 'auto' || (status === 'no-scenes' && state.mode === 'auto'),
  };

  const paused = status === 'auto' && state.paused === true;

  let program: DirectorBarView['program'] = null;
  if (!unavailable && programSceneId !== null) {
    const decision = state.decision;
    let seconds: number | null = null;
    if (decision && decision.sceneId === programSceneId) {
      const started = Date.parse(decision.at);
      seconds = Number.isNaN(started) ? null : Math.max(0, Math.floor((nowMs - started) / 1000));
    }
    program = {
      sceneId: programSceneId,
      name: project.scenes.find((scene) => scene.id === programSceneId)?.name ?? null,
      shot: sceneShot(project, programSceneId),
      seconds,
      onAir,
    };
  }

  const quiet = unavailable || status === 'failed';
  const scenes = new Map(project.scenes.map((scene) => [scene.id, scene.name]));
  const scores: DirectorScoreRow[] = quiet
    ? []
    : state.scores
        .filter((entry) => scenes.has(entry.sceneId))
        .map((entry) => ({
          sceneId: entry.sceneId,
          name: scenes.get(entry.sceneId)!,
          score: entry.score,
          lit: Math.round(clamp01(entry.score) * 10),
          onProgram: entry.sceneId === programSceneId,
          contributions: entry.contributions.map((part) => ({ rule: part.rule, value: part.value })),
        }));

  return {
    status,
    canSetMode,
    paused,
    canResume: paused,
    program,
    reason: quiet ? null : reasonOf(state, project),
    people: quiet ? [] : peopleOf(state, project),
    cameras: quiet ? [] : camerasOf(state, project),
    scores,
    limits,
  };
};

/** The same state with another mode, for the preview page. Manual takeover is the operator's choice. */
export const previewWithMode = (state: DirectorStatePayload, mode: DirectorMode): DirectorStatePayload => ({
  ...state,
  mode,
  paused: false,
  decision: mode === 'manual' && state.decision ? { ...state.decision, reason: { code: 'operator' } } : state.decision,
});

/**
 * The preview after a scene pick (contract 1.17, plan J 5.2): the pick is the new decision. In `auto` a scene the
 * director does not evaluate pauses it; in `manual` nothing pauses.
 */
export const previewWithPick = (
  state: DirectorStatePayload,
  sceneId: string,
  evaluated: boolean,
  at: string,
): DirectorStatePayload => ({
  ...state,
  paused: state.mode === 'auto' ? !evaluated : false,
  decision: { sceneId, at, reason: { code: 'operator' } },
});

/**
 * The demo of `director.pause` (part K6): auto waits and the shot stays. Bridge keeps `decision.at` (contract 1.18).
 * Only in `auto` without `failed`; otherwise the state is unchanged.
 */
export const previewWithPause = (state: DirectorStatePayload): DirectorStatePayload =>
  state.mode !== 'auto' || state.failed === true
    ? state
    : {
        ...state,
        paused: true,
        decision: state.decision ? { ...state.decision, reason: { code: 'operator' } } : state.decision,
      };

/** Bridge keeps the director in `auto` for a picked scene (contract 1.17 and later). */
export const pickKeepsAuto = (bridge: BridgeConnectionState): boolean =>
  bridge.status === 'connected' && bridge.hello.contract.major === 1 && bridge.hello.contract.minor >= 17;

/** Bridge pauses the director on `director.pause` (contract 1.18 and later). */
export const bridgePausesDirector = (bridge: BridgeConnectionState): boolean =>
  bridge.status === 'connected' && bridge.hello.contract.major === 1 && bridge.hello.contract.minor >= 18;
