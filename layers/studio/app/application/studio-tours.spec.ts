import { describe, expect, it } from 'vitest';

import type { Project } from '../models/project.domain';
import { createBridgeProjectSyncState } from './bridge-project-sync';
import { bridgeHasProject, studioTourConditions, tourBroadcast } from './studio-tours';

const quiet = { session: 'ready', bridgeRecording: null, localRecording: 'idle' } as const;

describe('what the tours ask about Studio', () => {
  it('counts a stream from its start until Bridge has stopped it', () => {
    expect(tourBroadcast(quiet)).toEqual({ streaming: false, recording: false });
    expect(tourBroadcast({ ...quiet, session: null })).toEqual({ streaming: false, recording: false });
    expect(tourBroadcast({ ...quiet, session: 'running' }).streaming).toBe(true);
    expect(tourBroadcast({ ...quiet, session: 'stopping' }).streaming).toBe(true);
  });

  it('counts a recording of Bridge and one of the browser', () => {
    expect(tourBroadcast({ ...quiet, bridgeRecording: { state: 'recording' } }).recording).toBe(true);
    expect(tourBroadcast({ ...quiet, bridgeRecording: { state: 'idle' } }).recording).toBe(false);
    expect(tourBroadcast({ ...quiet, localRecording: 'paused' }).recording).toBe(true);
    expect(tourBroadcast({ ...quiet, localRecording: 'completed' }).recording).toBe(false);
  });

  it('knows when Bridge has the project, also while an edit is on its way', () => {
    const loaded = {
      ...createBridgeProjectSyncState(),
      connected: true,
      local: 5,
      localProjectId: 'p1',
      bridge: 5,
      bridgeProject: { id: 'p1', name: 'Show' },
      bridgeSession: 'ready' as const,
    };
    expect(bridgeHasProject(loaded)).toBe(true);
    expect(bridgeHasProject({ ...loaded, local: 6, inFlight: { kind: 'update', revision: 6 } })).toBe(true);
    expect(bridgeHasProject({ ...loaded, bridgeProject: { id: 'p2', name: null } })).toBe(false);
    expect(bridgeHasProject({ ...loaded, bridgeSession: 'initializing' })).toBe(false);
    expect(bridgeHasProject({ ...loaded, refused: { kind: 'too_large', bytes: 1 } })).toBe(false);
    expect(bridgeHasProject(createBridgeProjectSyncState())).toBe(false);
  });

  it('sees a scene, an element in the edited scene, and that scene on Program', () => {
    const project = {
      scenes: [
        { id: 'a', elements: [{ id: 'text' }] },
        { id: 'b', elements: [] },
      ],
    } as unknown as Pick<Project, 'scenes'>;
    const conditions = (activeSceneId: string | null, programSceneId: string | null) =>
      studioTourConditions({ project, activeSceneId, programSceneId });

    expect(studioTourConditions({ project: null, activeSceneId: null, programSceneId: null })).toEqual({
      'scene-added': false,
      'element-added': false,
      'scene-on-program': false,
    });
    expect(conditions('a', 'b')).toEqual({ 'scene-added': true, 'element-added': true, 'scene-on-program': false });
    expect(conditions('b', 'b')).toEqual({ 'scene-added': true, 'element-added': false, 'scene-on-program': true });
  });
});
