import { describe, expect, it } from 'vitest';

import { bridgeHello } from '../models/bridge/examples.generated';
import type { BridgeConnectionState } from './bridge-connection';
import { programView, sceneProgramAction } from './program-view';

const scenes = [
  { id: 's-1', name: 'Intro' },
  { id: 's-2', name: 'Talk' },
];

const connected = (
  session: Extract<BridgeConnectionState, { status: 'connected' }>['session'],
  rtmp: 'idle' | 'live' | 'paused' = 'idle',
): BridgeConnectionState => ({
  status: 'connected',
  hello: bridgeHello.payload,
  session,
  rtmp: { state: rtmp, since: '2026-01-01T00:00:00Z' },
  devices: [],
  stats: [],
  sourceErrors: {},
  monitor: null,
  recording: null,
  benchmark: null,
  media: null,
  modules: null,
  plugins: null,
  hotkeys: null,
  windows: null,
});

describe('programView', () => {
  it('is standalone without Bridge', () => {
    expect(programView({ status: 'offline', attempt: 1 }, scenes, 's-1')).toEqual({ kind: 'standalone' });
  });

  it('says when Bridge has no project or a project without scenes', () => {
    expect(programView(connected(null), scenes, 's-1')).toEqual({ kind: 'not_loaded' });
    expect(programView(connected({ state: 'connected' }), scenes, 's-1')).toEqual({ kind: 'not_loaded' });
    expect(programView(connected({ state: 'ready', revision: 3 }), [], null)).toEqual({ kind: 'empty' });
  });

  it('names the Program scene and compares it with the edited one', () => {
    const state = connected({ state: 'ready', revision: 3, programSceneId: 's-2' });
    expect(programView(state, scenes, 's-1')).toEqual({
      kind: 'scene',
      sceneId: 's-2',
      name: 'Talk',
      activeIsProgram: false,
      onAir: false,
    });
    expect(programView(state, scenes, 's-2')).toMatchObject({ activeIsProgram: true });
  });

  it('is on air only while running with RTMP live', () => {
    const running = connected({ state: 'running', revision: 3, programSceneId: 's-1' }, 'live');
    expect(programView(running, scenes, 's-1')).toMatchObject({ onAir: true });
    const paused = connected({ state: 'running', revision: 3, programSceneId: 's-1' }, 'paused');
    expect(programView(paused, scenes, 's-1')).toMatchObject({ onAir: false });
  });

  it('keeps the id when Bridge runs a scene this document does not have', () => {
    const state = connected({ state: 'ready', revision: 3, programSceneId: 'other' });
    expect(programView(state, scenes, 's-1')).toMatchObject({ kind: 'scene', name: null });
  });
});

describe('sceneProgramAction', () => {
  const ready = { connected: true, canSetProgram: true, programSceneId: 's-1' };

  it('offers the button on a scene that is not on Program', () => {
    expect(sceneProgramAction(ready, 's-2')).toBe('ready');
  });

  it('shows a blocked button while Bridge cannot switch yet', () => {
    expect(sceneProgramAction({ ...ready, canSetProgram: false }, 's-2')).toBe('blocked');
  });

  it('has no button on the Program scene', () => {
    expect(sceneProgramAction(ready, 's-1')).toBeNull();
  });

  it('has no button without Bridge', () => {
    expect(sceneProgramAction({ connected: false, canSetProgram: false, programSceneId: null }, 's-2')).toBeNull();
  });
});
