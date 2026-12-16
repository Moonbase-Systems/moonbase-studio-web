import { describe, expect, it } from 'vitest';

import { bridgeIgnoresEarlyOffset } from './bridge-sync-offset';

const early = { mixesAudio: true, loadedProjectId: 'project-1', projectId: 'project-1', syncOffsetMs: -40 };

describe('bridgeIgnoresEarlyOffset', () => {
  it('is true for a negative offset while Bridge mixes this tab project', () => {
    expect(bridgeIgnoresEarlyOffset(early)).toBe(true);
    expect(bridgeIgnoresEarlyOffset({ ...early, syncOffsetMs: -1000 })).toBe(true);
  });

  it('is false for an offset of 0 or more', () => {
    expect(bridgeIgnoresEarlyOffset({ ...early, syncOffsetMs: 0 })).toBe(false);
    expect(bridgeIgnoresEarlyOffset({ ...early, syncOffsetMs: 1000 })).toBe(false);
  });

  it('needs Bridge to mix the program', () => {
    expect(bridgeIgnoresEarlyOffset({ ...early, mixesAudio: false })).toBe(false);
  });

  it('needs the project of this tab, not another one', () => {
    expect(bridgeIgnoresEarlyOffset({ ...early, loadedProjectId: 'project-2' })).toBe(false);
    expect(bridgeIgnoresEarlyOffset({ ...early, loadedProjectId: null })).toBe(false);
    expect(bridgeIgnoresEarlyOffset({ ...early, projectId: null, loadedProjectId: null })).toBe(false);
  });
});
