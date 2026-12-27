import type { ChannelId, MicrophoneId, PersonId, SceneId, SourceId, StudioCameraId } from './ids.domain';
import type { SceneElement } from './scene-element.domain';

/**
 * Metres on the floor. (0, 0) is a room corner; x grows to `room.width`, z to `room.depth`.
 */
export type FloorPoint = { x: number; z: number };
export type StudioRoom = { width: number; depth: number };
export type CameraShot = 'close' | 'medium' | 'wide';
export type CameraPriority = 1 | 2 | 3 | 4 | 5;
export type CameraTarget = { mode: 'auto' | 'manual'; personIds: PersonId[] };

export type StudioCamera = {
  id: StudioCameraId;
  name: string;
  /** A `camera` source of the project. */
  sourceId: SourceId;
  position: FloorPoint;
  /** Lens height above the floor, metres. */
  height: number;
  /** 0 looks toward +x, 90 toward +z (atan2(dz, dx)). Origin (0, 0) is a room corner. */
  rotationDeg: number;
  fovDeg: number;
  shot: CameraShot;
  priority: CameraPriority;
  /** With `auto`, Studio fills `personIds` from the camera cone (part D). */
  target: CameraTarget;
};

export type StudioPerson = { id: PersonId; name: string; position: FloorPoint; rotationDeg: number };

export type StudioMicrophone = {
  id: MicrophoneId;
  name: string;
  channelId: ChannelId;
  personId: PersonId | null;
  position: FloorPoint;
};

export type VirtualStudio = {
  room: StudioRoom;
  cameras: StudioCamera[];
  people: StudioPerson[];
  microphones: StudioMicrophone[];
};

/** `scene.settings.director`. Absent means the director may not choose the scene. */
export type SceneDirectorSettings = { enabled: boolean };

export type DirectorValue = boolean | number | string;

/** The values of one director plugin: a general field by its `id`, a tool's field as `toolId.fieldId`. */
export type DirectorPluginSettings = Record<string, DirectorValue>;

/**
 * `project.settings.director` (format 6): the director plugin of this project and the stored values.
 * `values` also keeps the settings of plugins that are not chosen now. A missing key takes the plugin's default.
 */
export type DirectorSettings = {
  plugin: string | null;
  values: Record<string, DirectorPluginSettings>;
};

export const DEFAULT_STUDIO_ROOM: StudioRoom = { width: 6, depth: 4 };
export const createEmptyStudio = (): VirtualStudio => ({
  room: { ...DEFAULT_STUDIO_ROOM },
  cameras: [],
  people: [],
  microphones: [],
});

export const directorSettingsOf = (project: { settings: { director?: DirectorSettings } }): DirectorSettings =>
  project.settings.director ?? { plugin: null, values: {} };

export const sceneDirectorEnabled = (scene: { settings: { director?: SceneDirectorSettings } }): boolean =>
  scene.settings.director?.enabled ?? false;

/** Sources a scene draws: visible elements, without overlays and audio visuals. Same rule as Bridge. */
export const sceneDrawnSourceIds = (scene: { elements: SceneElement[] }): Set<SourceId> => {
  const drawn = new Set<SourceId>();
  for (const element of scene.elements) {
    if (element.visibility && element.type !== 'overlay' && element.type !== 'audioVisual') {
      drawn.add(element.sourceId);
    }
  }
  return drawn;
};

/** People a scene shows, in `studio.people` order. Same rule as Bridge's `Project::scene_people`. */
export const scenePeople = (
  project: { studio?: VirtualStudio; scenes: { id: SceneId; elements: SceneElement[] }[] },
  sceneId: SceneId,
): StudioPerson[] => {
  const studio = project.studio;
  const scene = project.scenes.find((item) => item.id === sceneId);
  if (!studio || !scene) {
    return [];
  }
  const drawn = sceneDrawnSourceIds(scene);
  const shown = new Set(
    studio.cameras.filter((camera) => drawn.has(camera.sourceId)).flatMap((camera) => camera.target.personIds),
  );
  return studio.people.filter((person) => shown.has(person.id));
};
