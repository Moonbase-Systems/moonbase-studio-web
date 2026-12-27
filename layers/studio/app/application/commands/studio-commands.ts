import type { MicrophoneId, PersonId, SceneId, StudioCameraId } from '../../models/ids.domain';
import type { Project } from '../../models/project.domain';
import {
  createEmptyStudio,
  directorSettingsOf,
  type DirectorValue,
  type StudioCamera,
  type StudioMicrophone,
  type StudioPerson,
  type StudioRoom,
  type VirtualStudio,
} from '../../models/studio.domain';
import { portErr, portOk } from '../../ports/result';
import { assertInitialized, withClonedProject } from '../command-utils';
import type { CommandContext } from '../context';
import type { StudioError, StudioResult } from '../errors';
import { findSceneInProject, type StudioSession } from '../session';
import { refreshAutoTargets } from '../studio-geometry';

export type StudioCameraDraft = Omit<StudioCamera, 'id'>;
export type StudioCameraChanges = Partial<Omit<StudioCamera, 'id'>>;
export type StudioPersonDraft = Omit<StudioPerson, 'id'>;
export type StudioPersonChanges = Partial<Omit<StudioPerson, 'id'>>;
export type StudioMicrophoneDraft = Omit<StudioMicrophone, 'id'>;
export type StudioMicrophoneChanges = Partial<Omit<StudioMicrophone, 'id'>>;

const ensureStudio = (project: Project): VirtualStudio => {
  project.studio ??= createEmptyStudio();
  return project.studio;
};

/** Checks that apply to a project the command has not touched yet. */
type Check = (project: Project) => StudioError | null;

const ready = (session: StudioSession): StudioResult<Project> => {
  const initialized = assertInitialized(session);
  if (!initialized.ok) {
    return initialized;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }
  return portOk(session.project);
};

/**
 * Cameras and people decide who each `auto` camera sees. Working it out inside the command keeps
 * the result and its cause in one history step. Loading a document never calls this.
 */
const refreshTargets = (project: Project) => {
  project.studio = refreshAutoTargets(project.studio!);
};

const run = (
  session: StudioSession,
  ctx: CommandContext,
  checks: Check[],
  mutate: (project: Project) => void,
): StudioResult<StudioSession> => {
  const opened = ready(session);
  if (!opened.ok) {
    return opened;
  }
  for (const check of checks) {
    const error = check(opened.value);
    if (error) {
      return portErr(error);
    }
  }
  return withClonedProject(session, mutate, ctx);
};

const cameraSourceCheck =
  (sourceId: string | undefined): Check =>
  (project) => {
    if (sourceId === undefined) {
      return null;
    }
    const source = project.sources.find((item) => item.id === sourceId);
    if (!source) {
      return { kind: 'source-not-found', sourceId };
    }
    return source.type === 'camera'
      ? null
      : { kind: 'invalid-argument', message: 'A studio camera needs a camera source' };
  };

const channelCheck =
  (channelId: string | undefined): Check =>
  (project) =>
    channelId === undefined || project.audioMixer.channels.some((channel) => channel.id === channelId)
      ? null
      : { kind: 'channel-not-found', channelId };

const personCheck =
  (personId: PersonId | null | undefined): Check =>
  (project) =>
    personId === undefined || personId === null || project.studio?.people.some((person) => person.id === personId)
      ? null
      : { kind: 'studio-item-not-found', item: 'person', id: personId };

const itemCheck =
  (item: 'camera' | 'person' | 'microphone', id: string): Check =>
  (project) => {
    const list: { id: string }[] =
      (item === 'camera'
        ? project.studio?.cameras
        : item === 'person'
          ? project.studio?.people
          : project.studio?.microphones) ?? [];
    return list.some((entry) => entry.id === id) ? null : { kind: 'studio-item-not-found', item, id };
  };

export const updateStudioRoom = (
  session: StudioSession,
  changes: Partial<StudioRoom>,
  ctx: CommandContext,
): StudioResult<StudioSession> =>
  run(session, ctx, [], (project) => {
    const studio = ensureStudio(project);
    studio.room = { ...studio.room, ...changes };
  });

export const addStudioCamera = (
  session: StudioSession,
  draft: StudioCameraDraft,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  return run(session, ctx, [cameraSourceCheck(draft.sourceId)], (project) => {
    const camera: StudioCamera = { ...structuredClone(draft), id: ctx.generateId() };
    ensureStudio(project).cameras.push(camera);
    refreshTargets(project);
  });
};

export const updateStudioCamera = (
  session: StudioSession,
  cameraId: StudioCameraId,
  changes: StudioCameraChanges,
  ctx: CommandContext,
): StudioResult<StudioSession> =>
  run(session, ctx, [itemCheck('camera', cameraId), cameraSourceCheck(changes.sourceId)], (project) => {
    const camera = project.studio!.cameras.find((item) => item.id === cameraId)!;
    Object.assign(camera, structuredClone(changes));
    refreshTargets(project);
  });

export const removeStudioCamera = (
  session: StudioSession,
  cameraId: StudioCameraId,
  ctx: CommandContext,
): StudioResult<StudioSession> =>
  run(session, ctx, [itemCheck('camera', cameraId)], (project) => {
    project.studio!.cameras = project.studio!.cameras.filter((item) => item.id !== cameraId);
    refreshTargets(project);
  });

export const addStudioPerson = (
  session: StudioSession,
  draft: StudioPersonDraft,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  return run(session, ctx, [], (project) => {
    const person: StudioPerson = { ...structuredClone(draft), id: ctx.generateId() };
    ensureStudio(project).people.push(person);
    refreshTargets(project);
  });
};

export const updateStudioPerson = (
  session: StudioSession,
  personId: PersonId,
  changes: StudioPersonChanges,
  ctx: CommandContext,
): StudioResult<StudioSession> =>
  run(session, ctx, [itemCheck('person', personId)], (project) => {
    const person = project.studio!.people.find((item) => item.id === personId)!;
    Object.assign(person, structuredClone(changes));
    refreshTargets(project);
  });

/** Also clears the references to the person, so the studio never points at a person that is gone. */
export const removeStudioPerson = (
  session: StudioSession,
  personId: PersonId,
  ctx: CommandContext,
): StudioResult<StudioSession> =>
  run(session, ctx, [itemCheck('person', personId)], (project) => {
    const studio = project.studio!;
    studio.people = studio.people.filter((item) => item.id !== personId);
    for (const camera of studio.cameras) {
      camera.target.personIds = camera.target.personIds.filter((id) => id !== personId);
      if (camera.target.mode === 'manual' && camera.target.personIds.length === 0) {
        // A manual target with nobody left would be stuck: back to automatic.
        camera.target.mode = 'auto';
      }
    }
    for (const microphone of studio.microphones) {
      if (microphone.personId === personId) {
        microphone.personId = null;
      }
    }
    refreshTargets(project);
  });

export const addStudioMicrophone = (
  session: StudioSession,
  draft: StudioMicrophoneDraft,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  return run(session, ctx, [channelCheck(draft.channelId), personCheck(draft.personId)], (project) => {
    const microphone: StudioMicrophone = { ...structuredClone(draft), id: ctx.generateId() };
    ensureStudio(project).microphones.push(microphone);
  });
};

export const updateStudioMicrophone = (
  session: StudioSession,
  microphoneId: MicrophoneId,
  changes: StudioMicrophoneChanges,
  ctx: CommandContext,
): StudioResult<StudioSession> =>
  run(
    session,
    ctx,
    [itemCheck('microphone', microphoneId), channelCheck(changes.channelId), personCheck(changes.personId)],
    (project) => {
      const microphone = project.studio!.microphones.find((item) => item.id === microphoneId)!;
      Object.assign(microphone, structuredClone(changes));
    },
  );

export const removeStudioMicrophone = (
  session: StudioSession,
  microphoneId: MicrophoneId,
  ctx: CommandContext,
): StudioResult<StudioSession> =>
  run(session, ctx, [itemCheck('microphone', microphoneId)], (project) => {
    project.studio!.microphones = project.studio!.microphones.filter((item) => item.id !== microphoneId);
  });

export const setSceneDirectorEnabled = (
  session: StudioSession,
  sceneId: SceneId,
  enabled: boolean,
  ctx: CommandContext,
): StudioResult<StudioSession> =>
  run(
    session,
    ctx,
    [(project) => (findSceneInProject(project, sceneId) ? null : { kind: 'scene-not-found', sceneId })],
    (project) => {
      findSceneInProject(project, sceneId)!.settings.director = { enabled };
    },
  );

/** Chooses the director plugin of the project, `null` for none. Stored values of every plugin stay. */
export const setDirectorPlugin = (
  session: StudioSession,
  pluginId: string | null,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const opened = ready(session);
  if (opened.ok && directorSettingsOf(opened.value).plugin === pluginId) {
    return portOk(session);
  }
  return run(session, ctx, [], (project) => {
    project.settings.director = { ...directorSettingsOf(project), plugin: pluginId };
  });
};

/** Stores one value of a director plugin. `null` removes it, so the plugin's default applies again. */
export const setDirectorValue = (
  session: StudioSession,
  pluginId: string,
  key: string,
  value: DirectorValue | null,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const opened = ready(session);
  if (opened.ok && (directorSettingsOf(opened.value).values[pluginId]?.[key] ?? null) === value) {
    return portOk(session);
  }
  return run(session, ctx, [], (project) => {
    const settings = directorSettingsOf(project);
    const others = Object.entries(settings.values[pluginId] ?? {}).filter(([name]) => name !== key);
    const own = Object.fromEntries(value === null ? others : [...others, [key, value]]);
    project.settings.director = { ...settings, values: { ...settings.values, [pluginId]: own } };
  });
};
