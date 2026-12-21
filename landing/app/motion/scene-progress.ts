/* How far the page has scrolled through each scene. Plain module state: the 3D loop only reads it. */
import type { SceneProgressKey } from '../models/motion.domain';

const values = new Map<SceneProgressKey, number>();
const listeners = new Set<() => void>();

export const getSceneProgress = (key: SceneProgressKey): number => values.get(key) ?? 0;

export const setSceneProgress = (key: SceneProgressKey, value: number): void => {
  if (Number.isNaN(value)) return;
  const next = Math.min(Math.max(value, 0), 1);
  if (next === getSceneProgress(key)) return;
  values.set(key, next);
  listeners.forEach((listener) => listener());
};

export const onSceneProgress = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const resetSceneProgress = (): void => values.clear();
