import type { StudioItemRef } from '../models/editor.domain';
import { DEFAULT_STUDIO_ROOM, type FloorPoint, type StudioRoom, type VirtualStudio } from '../models/studio.domain';
import { coneFloorTriangle } from './studio-geometry';

export type StudioPlanItem =
  | {
      kind: 'camera';
      id: string;
      label: string;
      position: FloorPoint;
      height: number;
      rotationDeg: number;
      selected: boolean;
      cone: [FloorPoint, FloorPoint, FloorPoint];
    }
  | { kind: 'person'; id: string; label: string; position: FloorPoint; rotationDeg: number; selected: boolean }
  | { kind: 'microphone'; id: string; label: string; position: FloorPoint; selected: boolean };

export type StudioPlanModel = {
  room: StudioRoom;
  items: StudioPlanItem[];
  showGrid: boolean;
  showCones: boolean;
};

/** What the 3D model draws. Pure: the renderer only turns it into objects. */
export const toStudioPlanModel = (
  studio: VirtualStudio | null,
  selection: StudioItemRef | null,
  options: { showGrid: boolean; showCones: boolean },
): StudioPlanModel => {
  const room = studio?.room ?? { ...DEFAULT_STUDIO_ROOM };
  const isSelected = (kind: StudioItemRef['kind'], id: string) => selection?.kind === kind && selection.id === id;
  const items: StudioPlanItem[] = [];
  for (const camera of studio?.cameras ?? []) {
    items.push({
      kind: 'camera',
      id: camera.id,
      label: camera.name,
      position: { ...camera.position },
      height: camera.height,
      rotationDeg: camera.rotationDeg,
      selected: isSelected('camera', camera.id),
      cone: coneFloorTriangle(camera, room),
    });
  }
  for (const person of studio?.people ?? []) {
    items.push({
      kind: 'person',
      id: person.id,
      label: person.name,
      position: { ...person.position },
      rotationDeg: person.rotationDeg,
      selected: isSelected('person', person.id),
    });
  }
  for (const microphone of studio?.microphones ?? []) {
    items.push({
      kind: 'microphone',
      id: microphone.id,
      label: microphone.name,
      position: { ...microphone.position },
      selected: isSelected('microphone', microphone.id),
    });
  }
  return { room, items, showGrid: options.showGrid, showCones: options.showCones };
};

/** Inner grid lines only: the room edges are drawn with the room box. */
export const gridSegments = (room: StudioRoom, stepM = 1): [FloorPoint, FloorPoint][] => {
  const segments: [FloorPoint, FloorPoint][] = [];
  for (let x = stepM; x < room.width - 1e-9; x += stepM) {
    segments.push([
      { x, z: 0 },
      { x, z: room.depth },
    ]);
  }
  for (let z = stepM; z < room.depth - 1e-9; z += stepM) {
    segments.push([
      { x: 0, z },
      { x: room.width, z },
    ]);
  }
  return segments;
};
