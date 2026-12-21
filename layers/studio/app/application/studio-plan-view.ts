import type { Project } from '../models/project.domain';
import type { Scene } from '../models/scene.domain';
import {
  DEFAULT_STUDIO_ROOM,
  sceneDirectorEnabled,
  sceneDrawnSourceIds,
  scenePeople,
  type StudioCamera,
  type StudioMicrophone,
  type VirtualStudio,
} from '../models/studio.domain';
import type { StudioCameraDraft, StudioMicrophoneDraft, StudioPersonDraft } from './commands/studio-commands';
import { normalizeDeg } from './studio-geometry';

/** Narrower than the project file schema, which stays the only hard limit. */
export const STUDIO_LIMITS = {
  roomMin: 1,
  roomMax: 30,
  heightMin: 0.2,
  heightMax: 3,
  fovMin: 20,
  fovMax: 150,
} as const;
export const MIC_HEIGHT_M = 0.8;

/** Metres to 1 cm. Never returns `-0`. */
export const roundMeters = (value: number): number => Math.round(value * 100) / 100 + 0;

/** Whole degrees in [0, 360). */
export const normalizeRotationDeg = (deg: number): number => normalizeDeg(Math.round(deg));

const roomOf = (studio: VirtualStudio | null) => studio?.room ?? DEFAULT_STUDIO_ROOM;

export type PeopleSummary = { kind: 'everyone' | 'nobody' | 'people'; names: string[] };

const summarize = (people: { id: string; name: string }[], ids: string[]): PeopleSummary => {
  const names = people.filter((person) => ids.includes(person.id)).map((person) => person.name);
  if (names.length === 0) {
    return { kind: 'nobody', names: [] };
  }
  if (people.length >= 2 && names.length === people.length) {
    return { kind: 'everyone', names };
  }
  return { kind: 'people', names };
};

export const cameraTargetSummary = (studio: VirtualStudio, camera: StudioCamera): PeopleSummary =>
  summarize(studio.people, camera.target.personIds);

export const personMicrophone = (studio: VirtualStudio, personId: string): StudioMicrophone | null =>
  studio.microphones.find((microphone) => microphone.personId === personId) ?? null;

export const camerasSeeingPerson = (studio: VirtualStudio, personId: string): StudioCamera[] =>
  studio.cameras.filter((camera) => camera.target.personIds.includes(personId));

type SourcesOf = Pick<Project, 'sources'>;

/** Camera sources not used by another studio camera. The schema allows one camera per source. */
const freeCameraSources = (studio: VirtualStudio | null, project: SourcesOf) => {
  const used = new Set(studio?.cameras.map((camera) => camera.sourceId));
  return project.sources.filter((source) => source.type === 'camera' && !used.has(source.id));
};

/** `null` when no camera source is free: the plan cannot hold a camera without its own source. */
export const newCameraDraft = (
  studio: VirtualStudio | null,
  project: SourcesOf,
  name: string,
): StudioCameraDraft | null => {
  const source = freeCameraSources(studio, project)[0];
  if (!source) {
    return null;
  }
  const { width, depth } = roomOf(studio);
  return {
    name,
    sourceId: source.id,
    position: { x: roundMeters(width / 2), z: roundMeters(depth - 0.5) },
    height: 1.4,
    rotationDeg: 270,
    fovDeg: 60,
    shot: 'medium',
    priority: 3,
    target: { mode: 'auto', personIds: [] },
  };
};

export const newPersonDraft = (studio: VirtualStudio | null, name: string): StudioPersonDraft => {
  const { width, depth } = roomOf(studio);
  return { name, position: { x: roundMeters(width / 2), z: roundMeters(depth / 2) }, rotationDeg: 90 };
};

/** `null` when the mixer has no channel. A channel without a microphone is preferred. */
export const newMicrophoneDraft = (
  studio: VirtualStudio | null,
  project: Pick<Project, 'audioMixer'>,
  name: string,
): StudioMicrophoneDraft | null => {
  const channels = project.audioMixer.channels;
  const used = new Set(studio?.microphones.map((microphone) => microphone.channelId));
  const channel = channels.find((item) => !used.has(item.id)) ?? channels[0];
  if (!channel) {
    return null;
  }
  const { width, depth } = roomOf(studio);
  return {
    name,
    channelId: channel.id,
    personId: null,
    position: { x: roundMeters(width / 2), z: roundMeters(depth / 2 - 0.3) },
  };
};

/** Scenes that draw the camera's source, in project order. */
export const scenesUsingCamera = (project: Pick<Project, 'scenes'>, camera: Pick<StudioCamera, 'sourceId'>): Scene[] =>
  project.scenes.filter((scene) => sceneDrawnSourceIds(scene).has(camera.sourceId));

export type DirectorSceneRow = {
  sceneId: string;
  name: string;
  enabled: boolean;
  hasCameras: boolean;
  people: PeopleSummary;
};

export const directorSceneRows = (project: Pick<Project, 'scenes' | 'studio'>): DirectorSceneRow[] => {
  const studio = project.studio;
  const cameraSources = new Set(studio?.cameras.map((camera) => camera.sourceId));
  return project.scenes.map((scene) => {
    const hasCameras = [...sceneDrawnSourceIds(scene)].some((id) => cameraSources.has(id));
    const shown = scenePeople(project, scene.id).map((person) => person.id);
    return {
      sceneId: scene.id,
      name: scene.name,
      enabled: sceneDirectorEnabled(scene),
      hasCameras,
      people: summarize(studio?.people ?? [], shown),
    };
  });
};

export type PlanChoice = { value: string; label: string; disabled?: boolean; missing?: boolean };

/**
 * Camera sources to pick from. Sources of other cameras are disabled. A source that is gone
 * (removing a source does not remove the camera) comes back as a disabled `missing` entry
 * with an empty label, for the component to name.
 */
export const cameraSourceChoices = (project: Pick<Project, 'sources' | 'studio'>, cameraId?: string): PlanChoice[] => {
  const taken = new Set(project.studio?.cameras.filter((camera) => camera.id !== cameraId).map((c) => c.sourceId));
  const choices: PlanChoice[] = project.sources
    .filter((source) => source.type === 'camera')
    .map((source) => ({ value: source.id, label: source.name, disabled: taken.has(source.id) || undefined }));
  const current = project.studio?.cameras.find((camera) => camera.id === cameraId)?.sourceId;
  if (current && !project.sources.some((source) => source.id === current)) {
    choices.push({ value: current, label: '', disabled: true, missing: true });
  }
  return choices;
};

/** Mixer channels to pick from, plus a `missing` entry when the microphone's channel is gone. */
export const channelChoices = (project: Pick<Project, 'audioMixer'>, currentChannelId?: string): PlanChoice[] => {
  const choices: PlanChoice[] = project.audioMixer.channels.map((channel) => ({
    value: channel.id,
    label: channel.name,
  }));
  if (currentChannelId && !project.audioMixer.channels.some((channel) => channel.id === currentChannelId)) {
    choices.push({ value: currentChannelId, label: '', disabled: true, missing: true });
  }
  return choices;
};
