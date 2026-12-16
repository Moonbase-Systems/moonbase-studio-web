import { describe, expect, it } from 'vitest';

import type { RecordingState, SessionState } from '../models/bridge/contract.generated';
import { type PendingRecordingCommand, recordingControls } from './recording-controls';

const base = {
  canRecord: true,
  session: 'ready' as SessionState | null,
  recording: { state: 'idle' } as { state: RecordingState } | null,
  inSync: true,
  localActive: false,
  streamActive: false,
  pending: null as PendingRecordingCommand,
};

const controls = (input: Partial<typeof base> = {}) => recordingControls({ ...base, ...input });
const at = (state: RecordingState, rest: Partial<typeof base> = {}) => controls({ recording: { state }, ...rest });

describe('recording controls', () => {
  it('starts a Bridge recording from a ready session, with no stream', () => {
    expect(controls()).toEqual({
      target: 'bridge',
      active: false,
      status: 'idle',
      canStart: true,
      canStop: false,
      showStart: false,
    });
  });

  it('lets Record go to Bridge only when Bridge advertises the feature', () => {
    expect(controls({ canRecord: false })).toMatchObject({ target: 'local', canStart: false, showStart: false });
    // An older Bridge may still have a stale state value in a test double: the flag decides.
    expect(controls({ canRecord: false, recording: { state: 'recording' } })).toMatchObject({
      target: 'local',
      active: false,
      canStop: false,
    });
  });

  it('treats a missing first report as idle', () => {
    expect(controls({ recording: null })).toMatchObject({ status: 'idle', canStart: true });
  });

  it('starts also while a stream runs or stops', () => {
    expect(controls({ session: 'running', streamActive: true })).toMatchObject({ canStart: true, showStart: true });
    expect(controls({ session: 'stopping', streamActive: true })).toMatchObject({ canStart: true });
  });

  it('does not start without a loaded and synced document', () => {
    expect(controls({ session: 'connected' }).canStart).toBe(false);
    expect(controls({ session: 'error' }).canStart).toBe(false);
    expect(controls({ session: null }).canStart).toBe(false);
    expect(controls({ inSync: false }).canStart).toBe(false);
  });

  it('starts again from an error and from idle, and from nothing else', () => {
    expect(at('error').canStart).toBe(true);
    for (const state of ['starting', 'recording', 'stopping'] as const) {
      expect(at(state).canStart, state).toBe(false);
    }
  });

  it('stops in starting and recording only', () => {
    expect(at('starting').canStop).toBe(true);
    expect(at('recording').canStop).toBe(true);
    for (const state of ['idle', 'stopping', 'error'] as const) {
      expect(at(state).canStop, state).toBe(false);
    }
  });

  it('is active while the file is open, in any session state', () => {
    for (const state of ['starting', 'recording', 'stopping'] as const) {
      expect(at(state).active, state).toBe(true);
    }
    expect(at('error').active).toBe(false);
    expect(at('recording', { session: 'connected' }).canStop).toBe(true);
  });

  it('waits for the answer to a command', () => {
    expect(controls({ pending: 'start' }).canStart).toBe(false);
    expect(at('recording', { pending: 'stop' }).canStop).toBe(false);
  });

  it('offers its own Start only where the transport control has no Record button', () => {
    expect(controls({ streamActive: false }).showStart).toBe(false);
    expect(controls({ streamActive: true }).showStart).toBe(true);
    // Once the file is open the status takes its place.
    expect(at('recording', { streamActive: true }).showStart).toBe(false);
  });

  it('leaves a local recording that is already running with its own controls', () => {
    expect(controls({ localActive: true })).toMatchObject({ target: 'local', canStart: false, showStart: false });
    // Its Bridge counterpart is still shown if another tab records on Bridge.
    expect(at('recording', { localActive: true })).toMatchObject({ target: 'local', active: true });
  });
});
