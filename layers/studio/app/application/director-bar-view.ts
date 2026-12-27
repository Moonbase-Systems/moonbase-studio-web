import type {
  DirectorMode,
  DirectorPlugin,
  DirectorPluginsStatePayload,
  DirectorStatePayload,
  Signal,
} from '../models/bridge/contract.generated';
import type { Project } from '../models/project.domain';
import { type CameraShot, directorSettingsOf, sceneDrawnSourceIds } from '../models/studio.domain';
import { type BridgeConnectionState, isBridgeSessionUsable } from './bridge-connection';
import { pluginText } from './director-plugin-values';
import { findPlugin } from './director-plugins-view';
import { type DirectorReasonView, pluginReason } from './director-reason';
import { directorSceneRows } from './studio-plan-view';

export const INITIAL_DIRECTOR_STATE: DirectorStatePayload = {
  mode: 'manual',
  failed: false,
  paused: false,
  decision: null,
  next: null,
  plugin: null,
  signals: [],
  scores: [],
};

export type DirectorAvailability =
  | 'offline'
  | 'incompatible'
  /** Bridge has no director plugins (before contract 1.27). */
  | 'old-bridge'
  | 'not-loaded'
  | 'other-project'
  | 'ready';

export type DirectorStatus =
  | Exclude<DirectorAvailability, 'ready'>
  /** The project names no director. */
  | 'no-plugin'
  /** The project names a director Bridge did not find. */
  | 'plugin-missing'
  /** Its folder has no program for this computer. */
  | 'plugin-unsupported'
  /** Named and found, not running yet. */
  | 'plugin-starting'
  | 'failed'
  | 'no-scenes'
  | DirectorMode;

export type DirectorSignal = {
  kind: string;
  /** The word for the value (`on`/`off` of the manifest), or the name of the kind. */
  label: string;
  value: number;
  /** `value >= 0.5`. */
  on: boolean;
  /** The label is a word for the value, so no number is shown with it. */
  worded: boolean;
};

export type DirectorPersonRow = {
  personId: string;
  name: string;
  /** Why the row is empty, `null` with signals. */
  note: 'noMicrophone' | 'noSignal' | null;
  signals: DirectorSignal[];
};

export type DirectorCameraRow = { cameraId: string; name: string; signals: DirectorSignal[] };

export type DirectorContribution = { rule: string; name: string; value: number };

export type DirectorScoreRow = {
  sceneId: string;
  name: string;
  score: number;
  onProgram: boolean;
  contributions: DirectorContribution[];
};

export type DirectorNextView = {
  id: string;
  sceneId: string;
  name: string;
  shot: CameraShot | null;
  /** Announced time of the cut in ms since the epoch, `null` without one. */
  atMs: number | null;
  reason: DirectorReasonView;
};

export type DirectorBarView = {
  status: DirectorStatus;
  canSetMode: { auto: boolean; manual: boolean };
  /** `auto`, but the director waits for the operator (`director.state.paused`). */
  paused: boolean;
  /** "Back to auto" has something to do. */
  canResume: boolean;
  /** Id of the director of the project. */
  pluginId: string | null;
  program: {
    sceneId: string;
    name: string | null;
    shot: CameraShot | null;
    seconds: number | null;
    onAir: boolean;
  } | null;
  reason: DirectorReasonView | null;
  next: DirectorNextView | null;
  people: DirectorPersonRow[];
  cameras: DirectorCameraRow[];
  scores: DirectorScoreRow[];
};

type DirectorProject = Pick<Project, 'scenes' | 'studio' | 'settings'>;

export const directorAvailability = (bridge: BridgeConnectionState, projectId: string | null): DirectorAvailability => {
  if (bridge.status === 'incompatible') {
    return 'incompatible';
  }
  if (bridge.status !== 'connected') {
    return 'offline';
  }
  if (!bridge.hello.capabilities.features.includes('director_plugins')) {
    return 'old-bridge';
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

const reasonOf = (
  state: DirectorStatePayload,
  project: DirectorProject,
  plugin: DirectorPlugin | null,
  programSceneId: string | null,
): DirectorReasonView => {
  const decision = state.decision;
  if (!decision) {
    return { key: programSceneId === null ? 'none' : 'undecided' };
  }
  if (decision.reason.code !== 'operator') {
    return pluginReason(decision.reason, project.studio, plugin);
  }
  if (state.mode !== 'auto') {
    return { key: 'operator' };
  }
  if (state.paused !== true) {
    return { key: 'operatorPick' };
  }
  return { key: evaluatedSceneIds(project).includes(decision.sceneId) ? 'pausedHold' : 'paused' };
};

const signalOf = (signal: Signal, plugin: DirectorPlugin | null, locale: string): DirectorSignal => {
  const texts = plugin?.signals?.[signal.kind];
  const on = signal.value >= 0.5;
  const word = pluginText(on ? texts?.on : texts?.off, locale);
  return {
    kind: signal.kind,
    label: word || pluginText(texts?.name, locale) || signal.kind,
    value: signal.value,
    on,
    worded: word !== '',
  };
};

const signalsOf = (
  state: DirectorStatePayload,
  type: 'person' | 'camera',
  id: string,
  plugin: DirectorPlugin | null,
  locale: string,
): DirectorSignal[] =>
  state.signals
    .filter((signal) => signal.subject.type === type && signal.subject.id === id)
    .map((signal) => signalOf(signal, plugin, locale));

const peopleOf = (
  state: DirectorStatePayload,
  project: DirectorProject,
  plugin: DirectorPlugin | null,
  locale: string,
): DirectorPersonRow[] => {
  const studio = project.studio;
  if (!studio) {
    return [];
  }
  return studio.people.map((person) => {
    const signals = signalsOf(state, 'person', person.id, plugin, locale);
    const hasMicrophone = studio.microphones.some((microphone) => microphone.personId === person.id);
    let note: DirectorPersonRow['note'] = null;
    if (signals.length === 0) {
      note = hasMicrophone ? 'noSignal' : 'noMicrophone';
    }
    return { personId: person.id, name: person.name, note, signals };
  });
};

/** Studio cameras with a signal, in plan order. */
const camerasOf = (
  state: DirectorStatePayload,
  project: DirectorProject,
  plugin: DirectorPlugin | null,
  locale: string,
): DirectorCameraRow[] =>
  (project.studio?.cameras ?? []).flatMap((camera) => {
    const signals = signalsOf(state, 'camera', camera.id, plugin, locale);
    return signals.length > 0 ? [{ cameraId: camera.id, name: camera.name, signals }] : [];
  });

/** What the running director says about one camera now, in the words of its manifest. */
export const cameraSignals = (
  state: DirectorStatePayload | null,
  plugin: DirectorPlugin | null,
  cameraId: string,
  locale: string,
): DirectorSignal[] => (state ? signalsOf(state, 'camera', cameraId, plugin, locale) : []);

const statusOf = (input: {
  availability: DirectorAvailability;
  state: DirectorStatePayload;
  project: DirectorProject;
  plugins: DirectorPluginsStatePayload | null;
  pluginId: string | null;
}): DirectorStatus => {
  const { availability, state, project, plugins, pluginId } = input;
  if (availability !== 'ready') {
    return availability;
  }
  if (pluginId === null) {
    return 'no-plugin';
  }
  const plugin = findPlugin(plugins, pluginId);
  if (plugins && !plugin) {
    return 'plugin-missing';
  }
  if (plugin?.state === 'unsupported') {
    return 'plugin-unsupported';
  }
  if (state.failed === true || plugin?.state === 'failed') {
    return 'failed';
  }
  if (plugin?.state !== 'running') {
    return 'plugin-starting';
  }
  return evaluatedSceneIds(project).length === 0 ? 'no-scenes' : state.mode;
};

/** The statuses in which the plugin runs, so there is something to show. */
const RUNNING: ReadonlySet<DirectorStatus> = new Set(['auto', 'manual', 'no-scenes']);

export const directorBarView = (input: {
  availability: DirectorAvailability;
  state: DirectorStatePayload | null;
  plugins: DirectorPluginsStatePayload | null;
  project: DirectorProject;
  programSceneId: string | null;
  onAir: boolean;
  nowMs: number;
  locale: string;
}): DirectorBarView => {
  const { availability, project, plugins, programSceneId, onAir, nowMs, locale } = input;
  const state = input.state ?? INITIAL_DIRECTOR_STATE;
  const pluginId = directorSettingsOf(project).plugin;
  const plugin = findPlugin(plugins, pluginId);
  const status = statusOf({ availability, state, project, plugins, pluginId });

  const unavailable = availability !== 'ready';
  const running = RUNNING.has(status);
  const canSetMode = {
    auto: status === 'manual',
    manual: !unavailable && status !== 'manual' && state.mode === 'auto',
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

  /** A plugin that declares no signals and sends none gets no row that would wait for one. */
  const hasSignals = running && (Object.keys(plugin?.signals ?? {}).length > 0 || state.signals.length > 0);

  const scenes = new Map(project.scenes.map((scene) => [scene.id, scene.name]));
  const toolName = (rule: string) => pluginText(plugin?.tools?.find((tool) => tool.id === rule)?.name, locale) || rule;
  const scores: DirectorScoreRow[] = !running
    ? []
    : state.scores
        .filter((entry) => scenes.has(entry.sceneId))
        .map((entry) => ({
          sceneId: entry.sceneId,
          name: scenes.get(entry.sceneId)!,
          score: entry.score,
          onProgram: entry.sceneId === programSceneId,
          contributions: entry.contributions.map((part) => ({
            rule: part.rule,
            name: toolName(part.rule),
            value: part.value,
          })),
        }));

  let next: DirectorNextView | null = null;
  const announced = state.next;
  if (running && announced && announced.sceneId !== programSceneId && scenes.has(announced.sceneId)) {
    const at = announced.at ? Date.parse(announced.at) : Number.NaN;
    next = {
      id: announced.id,
      sceneId: announced.sceneId,
      name: scenes.get(announced.sceneId)!,
      shot: sceneShot(project, announced.sceneId),
      atMs: Number.isNaN(at) ? null : at,
      reason: pluginReason(announced.reason, project.studio, plugin),
    };
  }

  return {
    status,
    canSetMode,
    paused,
    canResume: paused,
    pluginId,
    program,
    reason: running ? reasonOf(state, project, plugin, programSceneId) : null,
    next,
    people: hasSignals ? peopleOf(state, project, plugin, locale) : [],
    cameras: hasSignals ? camerasOf(state, project, plugin, locale) : [],
    scores,
  };
};

/** The same state with another mode, for the preview page. Manual takeover is the operator's choice. */
export const previewWithMode = (state: DirectorStatePayload, mode: DirectorMode): DirectorStatePayload => ({
  ...state,
  mode,
  paused: false,
  next: null,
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
  next: null,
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
        next: null,
        decision: state.decision ? { ...state.decision, reason: { code: 'operator' } } : state.decision,
      };

/** Bridge keeps the director in `auto` for a picked scene (contract 1.17 and later). */
export const pickKeepsAuto = (bridge: BridgeConnectionState): boolean =>
  bridge.status === 'connected' && bridge.hello.contract.major === 1 && bridge.hello.contract.minor >= 17;

/** Bridge pauses the director on `director.pause` (contract 1.18 and later). */
export const bridgePausesDirector = (bridge: BridgeConnectionState): boolean =>
  bridge.status === 'connected' && bridge.hello.contract.major === 1 && bridge.hello.contract.minor >= 18;
