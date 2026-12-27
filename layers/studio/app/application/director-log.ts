import type { DirectorDecision } from '../models/bridge/contract.generated';
import type { Project } from '../models/project.domain';

export const DIRECTOR_LOG_SIZE = 3;

export type DirectorLogReason =
  | { key: 'speaker'; person: string; camera: string | null }
  | { key: 'speakerMany' }
  | { key: 'silenceWide' }
  | { key: 'score' }
  | { key: 'operator' }
  | { key: 'cameraOccluded'; camera: string }
  | { key: 'faceMissing'; camera: string }
  | { key: 'unknown' };

export type DirectorLogEntry = {
  sceneId: string;
  /** From the document when the change came, `null` for a scene it does not have. */
  sceneName: string | null;
  /** `decision.at` from Bridge (RFC 3339). */
  at: string;
  reason: DirectorLogReason;
};

/** The last changes of Program in this tab, newest first. Session state, never in the document. */
export type DirectorLog = { projectId: string | null; entries: readonly DirectorLogEntry[] };

export const EMPTY_DIRECTOR_LOG: DirectorLog = { projectId: null, entries: [] };

/** The reason of a decision in short words; names are taken from the document now. */
export const directorLogReason = (decision: DirectorDecision, project: Pick<Project, 'studio'>): DirectorLogReason => {
  const { code, personId, cameraId } = decision.reason;
  const camera = project.studio?.cameras.find((item) => item.id === cameraId) ?? null;
  switch (code) {
    case 'speaker': {
      if (!personId) {
        return { key: 'speakerMany' };
      }
      const person = project.studio?.people.find((item) => item.id === personId);
      return person ? { key: 'speaker', person: person.name, camera: camera?.name ?? null } : { key: 'unknown' };
    }
    case 'silence_wide':
      return { key: 'silenceWide' };
    case 'score':
      return { key: 'score' };
    case 'operator':
      return { key: 'operator' };
    case 'camera_occluded':
      return camera ? { key: 'cameraOccluded', camera: camera.name } : { key: 'unknown' };
    case 'face_missing':
      return camera ? { key: 'faceMissing', camera: camera.name } : { key: 'unknown' };
    default:
      return { key: 'unknown' };
  }
};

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
  },
): DirectorLog => {
  const current = input.projectId === log.projectId ? log : { projectId: input.projectId, entries: [] };
  const { decision, project } = input;
  if (!input.ready || decision === null || project === null) {
    return current;
  }
  if (decision.sceneId === current.entries[0]?.sceneId) {
    return current;
  }
  const entry: DirectorLogEntry = {
    sceneId: decision.sceneId,
    sceneName: project.scenes.find((scene) => scene.id === decision.sceneId)?.name ?? null,
    at: decision.at,
    reason: directorLogReason(decision, project),
  };
  return { projectId: current.projectId, entries: [entry, ...current.entries].slice(0, DIRECTOR_LOG_SIZE) };
};
