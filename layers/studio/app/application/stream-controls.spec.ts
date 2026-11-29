import { describe, expect, it } from 'vitest';

import { streamControls } from './stream-controls';

const base = { canPublish: true, inSync: true, pending: null } as const;

describe('stream controls', () => {
  it('starts only from a ready session with this document and an output', () => {
    expect(streamControls({ ...base, session: 'ready', rtmp: 'idle' })).toMatchObject({
      active: false,
      transport: 'idle',
      status: 'idle',
      canStart: true,
      canStop: false,
    });
    expect(streamControls({ ...base, session: 'connected', rtmp: 'idle' }).canStart).toBe(false);
    expect(streamControls({ ...base, session: 'ready', rtmp: 'idle', canPublish: false }).canStart).toBe(false);
    expect(streamControls({ ...base, session: 'ready', rtmp: 'idle', inSync: false }).canStart).toBe(false);
    expect(streamControls({ ...base, session: null, rtmp: null }).canStart).toBe(false);
  });

  it('follows the RTMP state while running', () => {
    expect(streamControls({ ...base, session: 'running', rtmp: 'connecting' })).toMatchObject({
      active: true,
      transport: 'live',
      status: 'connecting',
      canPause: false,
      canResume: false,
      canStop: true,
    });
    expect(streamControls({ ...base, session: 'running', rtmp: 'live' })).toMatchObject({
      status: 'live',
      canPause: true,
      canStop: true,
    });
    expect(streamControls({ ...base, session: 'running', rtmp: 'paused' })).toMatchObject({
      transport: 'paused',
      status: 'paused',
      canResume: true,
      canPause: false,
    });
    expect(streamControls({ ...base, session: 'running', rtmp: 'error' })).toMatchObject({
      transport: 'paused',
      status: 'error',
      canResume: true,
    });
  });

  it('shows stopping and allows nothing while it lasts', () => {
    expect(streamControls({ ...base, session: 'stopping', rtmp: 'idle' })).toMatchObject({
      active: true,
      status: 'stopping',
      canStart: false,
      canPause: false,
      canResume: false,
      canStop: false,
    });
  });

  it('waits while a command is unanswered', () => {
    const controls = streamControls({ ...base, session: 'running', rtmp: 'live', pending: 'pause' });
    expect(controls.status).toBe('live');
    expect([controls.canPause, controls.canStop]).toEqual([false, false]);
  });
});
