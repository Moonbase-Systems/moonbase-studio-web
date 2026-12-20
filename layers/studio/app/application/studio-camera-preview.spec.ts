import { describe, expect, it } from 'vitest';

import { studioCameraPreviewState } from './studio-camera-preview';

const ready = {
  sourceId: 'src',
  sourceExists: true,
  connected: true,
  canPreviewSources: true,
  loadedProjectId: 'p1',
  projectId: 'p1',
};

describe('studioCameraPreviewState', () => {
  it('is live when Bridge can show the source of the open project', () => {
    expect(studioCameraPreviewState(ready)).toBe('live');
  });

  it('has no source for a missing or removed source', () => {
    expect(studioCameraPreviewState({ ...ready, sourceId: null })).toBe('no-source');
    expect(studioCameraPreviewState({ ...ready, sourceExists: false })).toBe('no-source');
  });

  it('is offline without a connection', () => {
    expect(studioCameraPreviewState({ ...ready, connected: false })).toBe('offline');
  });

  it('is unsupported when Bridge has no source preview', () => {
    expect(studioCameraPreviewState({ ...ready, canPreviewSources: false })).toBe('unsupported');
  });

  it('is another project when Bridge has loaded a different one', () => {
    expect(studioCameraPreviewState({ ...ready, loadedProjectId: 'p2' })).toBe('other-project');
    expect(studioCameraPreviewState({ ...ready, loadedProjectId: null })).toBe('other-project');
  });

  it('lets a missing source win over a missing connection', () => {
    expect(studioCameraPreviewState({ ...ready, sourceId: null, connected: false })).toBe('no-source');
  });
});
