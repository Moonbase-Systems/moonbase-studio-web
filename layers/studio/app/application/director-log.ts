import type { DirectorDecision, DirectorPlugin } from '../models/bridge/contract.generated';
import type { Project } from '../models/project.domain';
import { type PluginReason, pluginReason } from './director-reason';

export const DIRECTOR_LOG_SIZE = 3;

export type DirectorLogReason = { key: 'operator' } | PluginReason;

export type DirectorLogEntry = {
  sceneId: string;
  /** From the document when the change came, `null` for a scene it does not have. */
  sceneName: string | null;
  /** `decision.at` from Bridge (RFC 3339). */
  at: string;
  reason: DirectorLogReason;
};

/** The last changes of Program in this tab, newest first. Session state, never in the document. */
export type DirectorLog = {
  projectId: string | null;
  entries: readonly DirectorLogEntry[];
  /** `at` of the decision that was still about the project before this one. It never enters the log. */
  staleAt?: string;
};

export const EMPTY_DIRECTOR_LOG: DirectorLog = { projectId: null, entries: [] };

/** The reason of a decision; names are taken from the document now. */
export const directorLogReason = (
  decision: DirectorDecision,
  project: Pick<Project, 'studio'>,
  plugin: Pick<DirectorPlugin, 'reasons'> | null,
): DirectorLogReason =>
  decision.reason.code === 'operator' ? { key: 'operator' } : pluginReason(decision.reason, project.studio, plugin);

/**
 * The log after one `director.state`. A new entry only when the Program scene changed:
 * the same scene with a new `at` (mode change, resume, reconnect) is not a change. Returns the
 * same object when nothing changed.
 */
export const nextDirectorLog = (
  log: DirectorLog,
  input: {
    ready: boolean;
    projectId: string | null;
    decision: DirectorDecision | null;
    project: Pick<Project, 'scenes' | 'studio'> | null;
    plugin: Pick<DirectorPlugin, 'reasons'> | null;
  },
): DirectorLog => {
  let current: DirectorLog = input.projectId === log.projectId ? log : { projectId: input.projectId, entries: [] };
  const { decision, project, plugin } = input;
  // After a switch of project the decision of the one before stays until Bridge has loaded the new one.
  const switching =
    current.entries.length === 0 && log !== EMPTY_DIRECTOR_LOG && (current !== log || current.staleAt !== undefined);
  if (!input.ready && switching && decision !== null && current.staleAt !== decision.at) {
    current = { ...current, staleAt: decision.at };
  }
  if (!input.ready || decision === null || project === null || decision.at === current.staleAt) {
    return current;
  }
  if (decision.sceneId === current.entries[0]?.sceneId) {
    return current;
  }
  const entry: DirectorLogEntry = {
    sceneId: decision.sceneId,
    sceneName: project.scenes.find((scene) => scene.id === decision.sceneId)?.name ?? null,
    at: decision.at,
    reason: directorLogReason(decision, project, plugin),
  };
  return { ...current, entries: [entry, ...current.entries].slice(0, DIRECTOR_LOG_SIZE) };
};
