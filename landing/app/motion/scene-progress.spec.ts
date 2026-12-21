import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getSceneProgress, onSceneProgress, resetSceneProgress, setSceneProgress } from './scene-progress';

describe('scene progress', () => {
  beforeEach(resetSceneProgress);

  it('is 0 when never set', () => {
    expect(getSceneProgress('launch')).toBe(0);
  });

  it('clamps to 0..1 and ignores values that are not numbers', () => {
    setSceneProgress('launch', 3);
    expect(getSceneProgress('launch')).toBe(1);
    setSceneProgress('launch', -1);
    expect(getSceneProgress('launch')).toBe(0);
    setSceneProgress('launch', Number.NaN);
    expect(getSceneProgress('launch')).toBe(0);
  });

  it('tells the listeners about changes only, until they leave', () => {
    const listener = vi.fn();
    const stop = onSceneProgress(listener);

    setSceneProgress('separation', 0);
    setSceneProgress('separation', 0.5);
    setSceneProgress('separation', 0.5);
    expect(listener).toHaveBeenCalledTimes(1);

    stop();
    setSceneProgress('separation', 0.6);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
