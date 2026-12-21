import { describe, expect, it } from 'vitest';

import { systemAudioFromBridge } from './bridge-system-audio';

const ready = { playsSystemAudio: true, mixesAudio: true, loadedProjectId: 'project-1', projectId: 'project-1' };

describe('systemAudioFromBridge', () => {
  it('is true when Bridge advertises it, mixes, and has this tab project', () => {
    expect(systemAudioFromBridge(ready)).toBe(true);
  });

  it('needs the feature', () => {
    expect(systemAudioFromBridge({ ...ready, playsSystemAudio: false })).toBe(false);
  });

  it('needs Bridge to mix the program', () => {
    expect(systemAudioFromBridge({ ...ready, mixesAudio: false })).toBe(false);
  });

  it('needs the project of this tab, not another one', () => {
    expect(systemAudioFromBridge({ ...ready, loadedProjectId: 'project-2' })).toBe(false);
    expect(systemAudioFromBridge({ ...ready, loadedProjectId: null })).toBe(false);
    expect(systemAudioFromBridge({ ...ready, projectId: null, loadedProjectId: null })).toBe(false);
  });
});
