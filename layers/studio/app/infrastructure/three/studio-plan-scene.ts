import { Group, type Object3D } from 'three';

import type { StudioPlanModel } from '../../application/studio-plan-model';
import { disposeObjectTree } from './dispose-object';
import {
  createConeObject,
  createGridObject,
  createItemObject,
  type CreateLabel,
  createRoomObject,
} from './studio-plan-objects';
import type { StudioPlanColors } from './three-colors';

type Entry = { signature: string; object: Object3D };

/**
 * The objects of the plan, kept in step with a model. An object lives as long as its key and
 * signature stay the same: moving one camera rebuilds only that camera, not its neighbours.
 */
export const createPlanScene = (initialColors: StudioPlanColors, createLabel: CreateLabel) => {
  let colors = initialColors;
  const root = new Group();
  const entries = new Map<string, Entry>();

  const keep = (key: string, signature: string, build: () => Object3D, seen: Set<string>) => {
    seen.add(key);
    const entry = entries.get(key);
    if (entry && entry.signature === signature) {
      return;
    }
    if (entry) {
      disposeObjectTree(entry.object);
    }
    const object = build();
    root.add(object);
    entries.set(key, { signature, object });
  };

  const sync = (model: StudioPlanModel) => {
    const seen = new Set<string>();
    const room = JSON.stringify(model.room);
    keep('room', room, () => createRoomObject(model.room, colors), seen);
    if (model.showGrid) {
      keep('grid', room, () => createGridObject(model.room, colors), seen);
    }
    for (const item of model.items) {
      keep(`${item.kind}:${item.id}`, JSON.stringify(item), () => createItemObject(item, colors, createLabel), seen);
      if (item.kind === 'camera' && model.showCones) {
        keep(
          `cone:${item.id}`,
          JSON.stringify([item.cone, item.selected]),
          () => {
            const cone = createConeObject(item.cone, item.selected, colors);
            cone.userData.studioCone = true;
            return cone;
          },
          seen,
        );
      }
    }
    for (const [key, entry] of entries) {
      if (!seen.has(key)) {
        disposeObjectTree(entry.object);
        entries.delete(key);
      }
    }
  };

  const dispose = () => {
    for (const entry of entries.values()) {
      disposeObjectTree(entry.object);
    }
    entries.clear();
  };

  /** Drops every object: the next `sync` builds them in the new colours. */
  const setColors = (next: StudioPlanColors) => {
    colors = next;
    dispose();
  };

  return { root, sync, setColors, dispose };
};
