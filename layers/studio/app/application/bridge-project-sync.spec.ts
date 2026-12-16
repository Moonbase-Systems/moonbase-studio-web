import { describe, expect, it } from 'vitest';

import {
  type BridgeProjectSyncEvent,
  type BridgeProjectSyncState,
  createBridgeProjectSyncState,
  foreignProgram,
  isProjectInSync,
  reduceBridgeProjectSync,
} from './bridge-project-sync';

const T = 1_764_000_000_000;

const run = (events: BridgeProjectSyncEvent[], from = createBridgeProjectSyncState()) => {
  let state: BridgeProjectSyncState = from;
  const actions = [];
  for (const event of events) {
    const step = reduceBridgeProjectSync(state, event);
    state = step.state;
    actions.push(step.action);
  }
  return { state, actions, last: actions.at(-1) };
};

const ready = (
  revision: number | null = null,
  session: 'connected' | 'ready' | 'running' = 'connected',
): BridgeProjectSyncEvent => ({ kind: 'bridge_ready', session, revision, formats: [4], formatVersion: 4, now: T });

const ack = { kind: 'answer', result: { kind: 'ack' } } as const;

describe('bridge project sync', () => {
  it('loads the open project after the handshake', () => {
    const { state, last } = run([{ kind: 'project_opened', now: T, projectId: 'p1' }, ready()]);
    expect(last).toEqual({ kind: 'send_load', revision: T * 1000 });
    expect(state.inFlight).toEqual({ kind: 'load', revision: T * 1000 });
  });

  it('loads when a project opens while connected', () => {
    const { last } = run([ready(), { kind: 'project_opened', now: T + 5, projectId: 'p1' }]);
    expect(last).toEqual({ kind: 'send_load', revision: (T + 5) * 1000 });
  });

  it('sends nothing without a project or without Bridge', () => {
    expect(run([ready()]).last).toEqual({ kind: 'none' });
    expect(run([{ kind: 'project_opened', now: T, projectId: 'p1' }]).last).toEqual({ kind: 'none' });
  });

  it('updates on top of the confirmed revision after a change', () => {
    const { state, last } = run([
      { kind: 'project_opened', now: T, projectId: 'p1' },
      ready(),
      ack,
      { kind: 'document_changed', now: T + 1 },
    ]);
    expect(last).toEqual({ kind: 'send_update', baseRevision: T * 1000, revision: (T + 1) * 1000 });
    expect(state.bridge).toBe(T * 1000);
  });

  it('keeps one command in flight and sends only the newest document after the answer', () => {
    const { actions, state } = run([
      { kind: 'project_opened', now: T, projectId: 'p1' },
      ready(),
      ack,
      { kind: 'document_changed', now: T + 1 },
      { kind: 'document_changed', now: T + 2 },
      { kind: 'document_changed', now: T + 3 },
      ack,
    ]);
    expect(actions.slice(3)).toEqual([
      { kind: 'send_update', baseRevision: T * 1000, revision: (T + 1) * 1000 },
      { kind: 'none' },
      { kind: 'none' },
      { kind: 'send_update', baseRevision: (T + 1) * 1000, revision: (T + 3) * 1000 },
    ]);
    expect(state.inFlight?.revision).toBe((T + 3) * 1000);
  });

  it('is in sync once Bridge confirms the newest revision', () => {
    const { state } = run([{ kind: 'project_opened', now: T, projectId: 'p1' }, ready(), ack]);
    expect(isProjectInSync(state)).toBe(true);
    expect(isProjectInSync(run([{ kind: 'document_changed', now: T + 1 }], state).state)).toBe(false);
  });

  it('revisions grow even when the clock does not', () => {
    const { state } = run([
      { kind: 'project_opened', now: T, projectId: 'p1' },
      { kind: 'document_changed', now: T },
      { kind: 'document_changed', now: T - 10 },
    ]);
    expect(state.local).toBe(T * 1000 + 2);
  });

  it('does not reload when Bridge already has this revision after a reconnect', () => {
    const { state } = run([{ kind: 'project_opened', now: T, projectId: 'p1' }, ready(), ack, { kind: 'bridge_lost' }]);
    expect(run([ready(T * 1000, 'ready')], state).last).toEqual({ kind: 'none' });
  });

  it('a revision conflict falls back to session.load', () => {
    const { last } = run([
      { kind: 'project_opened', now: T, projectId: 'p1' },
      ready(),
      ack,
      { kind: 'document_changed', now: T + 1 },
      { kind: 'answer', result: { kind: 'rejected', code: 'revision_conflict', message: 'conflict' } },
    ]);
    expect(last).toEqual({ kind: 'send_load', revision: (T + 1) * 1000 });
  });

  it('a session.state from another tab does not trigger a reload', () => {
    const { state } = run([{ kind: 'project_opened', now: T, projectId: 'p1' }, ready(), ack]);
    expect(run([{ kind: 'bridge_session', session: 'ready' }], state).last).toEqual({ kind: 'none' });
  });

  it('a tab reloaded during a stream updates on top of the running revision', () => {
    const { last } = run([{ kind: 'project_opened', now: T, projectId: 'p1' }, ready(5, 'running')]);
    expect(last).toEqual({ kind: 'send_update', baseRevision: 5, revision: T * 1000 });
  });

  it('moves past a higher revision left by an earlier tab', () => {
    const higher = (T + 60_000) * 1000;
    const { last } = run([{ kind: 'project_opened', now: T, projectId: 'p1' }, ready(higher, 'running')]);
    expect(last).toEqual({ kind: 'send_update', baseRevision: higher, revision: higher + 1 });
  });

  it('a refused document waits for the next change', () => {
    const refused = run([
      { kind: 'project_opened', now: T, projectId: 'p1' },
      ready(),
      {
        kind: 'answer',
        result: {
          kind: 'rejected',
          code: 'invalid_project',
          message: 'bad',
          details: { path: 'project.scenes[0]' },
        },
      },
    ]);
    expect(refused.last).toEqual({ kind: 'none' });
    expect(refused.state.refused).toMatchObject({ kind: 'invalid_project', details: { path: 'project.scenes[0]' } });
    // A restarted (possibly updated) Bridge gets the same document again.
    expect(run([{ kind: 'bridge_lost' }, ready()], refused.state).last).toEqual({
      kind: 'send_load',
      revision: T * 1000,
    });

    const next = run([{ kind: 'document_changed', now: T + 1 }], refused.state);
    expect(next.last).toEqual({ kind: 'send_load', revision: (T + 1) * 1000 });
    expect(next.state.refused).toBeNull();
  });

  it('an unsupported format stops sending until Bridge changes', () => {
    const fromHello = run([
      { kind: 'project_opened', now: T, projectId: 'p1' },
      { kind: 'bridge_ready', session: 'connected', revision: null, formats: [5], formatVersion: 4, now: T },
    ]);
    expect(fromHello.last).toEqual({ kind: 'none' });
    expect(fromHello.state.refused).toEqual({ kind: 'unsupported_format', formatVersion: 4, supported: [5] });
    expect(run([{ kind: 'document_changed', now: T + 1 }], fromHello.state).last).toEqual({ kind: 'none' });

    const updated = run([{ kind: 'bridge_lost' }, ready()], fromHello.state);
    expect(updated.last).toMatchObject({ kind: 'send_load' });

    const fromError = run([
      { kind: 'project_opened', now: T, projectId: 'p1' },
      { kind: 'bridge_ready', session: 'connected', revision: null, formats: undefined, formatVersion: 4, now: T },
      {
        kind: 'answer',
        result: {
          kind: 'rejected',
          code: 'invalid_project',
          message: 'formatVersion',
          details: { formatVersion: 4, supported: [5] },
        },
      },
    ]);
    expect(fromError.state.refused).toEqual({ kind: 'unsupported_format', formatVersion: 4, supported: [5] });
  });

  it('a busy Bridge is retried when its session allows it', () => {
    const busy = run([
      { kind: 'project_opened', now: T, projectId: 'p1' },
      ready(null, 'connected'),
      { kind: 'answer', result: { kind: 'rejected', code: 'invalid_state', message: 'running' } },
    ]);
    expect(busy.state.waitingForBridge).toBe(true);
    expect(run([{ kind: 'bridge_session', session: 'ready' }], busy.state).last).toMatchObject({
      kind: 'send_load',
    });
  });

  it('a timeout resends on the last confirmed revision', () => {
    const { last } = run([
      { kind: 'project_opened', now: T, projectId: 'p1' },
      ready(),
      ack,
      { kind: 'document_changed', now: T + 1 },
      { kind: 'answer', result: { kind: 'timeout' } },
    ]);
    expect(last).toEqual({ kind: 'send_update', baseRevision: T * 1000, revision: (T + 1) * 1000 });
  });

  it('losing Bridge drops the command in flight, and a closed project stops sending', () => {
    const lost = run([{ kind: 'project_opened', now: T, projectId: 'p1' }, ready(), { kind: 'bridge_lost' }]);
    expect(lost.state.inFlight).toBeNull();
    expect(lost.state.connected).toBe(false);

    const closed = run([{ kind: 'project_closed' }, ready()], lost.state);
    expect(closed.last).toEqual({ kind: 'none' });
  });

  it('a document above the frame limit is not sent again until it changes', () => {
    const big = run([
      { kind: 'project_opened', now: T, projectId: 'p1' },
      ready(),
      { kind: 'too_large', bytes: 20_000_000 },
    ]);
    expect(big.state.refused).toEqual({ kind: 'too_large', bytes: 20_000_000 });
    expect(big.state.inFlight).toBeNull();
    expect(run([{ kind: 'bridge_session', session: 'ready' }], big.state).last).toEqual({ kind: 'none' });
    expect(run([{ kind: 'document_changed', now: T + 1 }], big.state).last).toMatchObject({ kind: 'send_load' });
  });
});

describe('reload during a stream', () => {
  const live = (revision: number, project: { id: string; name: string | null }): BridgeProjectSyncEvent => ({
    kind: 'bridge_ready',
    session: 'running',
    revision,
    formats: [4],
    formatVersion: 4,
    now: T,
    project,
  });

  it('a restored working copy with the revision Bridge runs sends nothing', () => {
    const { state, actions } = run([
      { kind: 'project_opened', now: T, projectId: 'p1', revision: 42 },
      live(42, { id: 'p1', name: 'Show' }),
    ]);
    expect(actions.every((action) => action.kind === 'none')).toBe(true);
    expect(isProjectInSync(state)).toBe(true);
  });

  it('a restored copy behind Bridge updates the same project', () => {
    const { last } = run([
      { kind: 'project_opened', now: T, projectId: 'p1', revision: 40 },
      live(42, { id: 'p1', name: 'Show' }),
    ]);
    expect(last).toMatchObject({ kind: 'send_update', baseRevision: 42 });
  });

  it('a copy restored after the handshake moves past the newer revision Bridge runs', () => {
    // A reload right after an edit: Bridge had the edit, the saved copy did not.
    const { state, last } = run([
      live(T * 1000 + 5, { id: 'p1', name: 'Show' }),
      { kind: 'project_opened', now: T, projectId: 'p1', revision: 40 },
    ]);
    expect(last).toEqual({ kind: 'send_update', baseRevision: T * 1000 + 5, revision: T * 1000 + 6 });
    expect(isProjectInSync(reduceBridgeProjectSync(state, ack).state)).toBe(true);
  });

  it('never replaces a running program of another project', () => {
    const { state, last } = run([
      { kind: 'project_opened', now: T, projectId: 'p2' },
      live(42, { id: 'p1', name: 'Show' }),
    ]);
    expect(last).toEqual({ kind: 'none' });
    expect(foreignProgram(state)).toEqual({ id: 'p1', name: 'Show' });
    expect(state.waitingForBridge).toBe(true);
  });

  it('loads its project once the other stream stops', () => {
    const { state } = run([{ kind: 'project_opened', now: T, projectId: 'p2' }, live(42, { id: 'p1', name: 'Show' })]);
    const step = reduceBridgeProjectSync(state, { kind: 'bridge_session', session: 'ready' });
    expect(step.action).toMatchObject({ kind: 'send_update', baseRevision: 42 });
    expect(foreignProgram(step.state)).toBeNull();
  });

  it('a Bridge that does not report its project is trusted as before', () => {
    const { last } = run([
      { kind: 'project_opened', now: T, projectId: 'p2' },
      { kind: 'bridge_ready', session: 'running', revision: 42, formats: [4], formatVersion: 4, now: T },
    ]);
    expect(last).toMatchObject({ kind: 'send_update' });
  });
});

describe('while Bridge records', () => {
  const recording = (id: string, name: string): BridgeProjectSyncEvent => ({
    kind: 'bridge_ready',
    session: 'ready',
    revision: 42,
    formats: [4],
    formatVersion: 4,
    now: T,
    project: { id, name },
    recording: true,
  });

  it('does not send another project and says whose recording it is', () => {
    const { state, last } = run([{ kind: 'project_opened', now: T, projectId: 'p2' }, recording('p1', 'Show')]);
    expect(last).toEqual({ kind: 'none' });
    expect(foreignProgram(state)).toEqual({ id: 'p1', name: 'Show' });
    expect(state.waitingForBridge).toBe(true);
  });

  it('sends its document once the recording ends, without a session event of its own', () => {
    const { state } = run([{ kind: 'project_opened', now: T, projectId: 'p2' }, recording('p1', 'Show')]);
    const step = reduceBridgeProjectSync(state, { kind: 'bridge_session', session: 'ready', recording: false });
    expect(step.action).toMatchObject({ kind: 'send_update', baseRevision: 42 });
    expect(foreignProgram(step.state)).toBeNull();
  });

  it('keeps waiting while the recording goes on and the stream stops', () => {
    const { state } = run([{ kind: 'project_opened', now: T, projectId: 'p2' }, recording('p1', 'Show')]);
    const step = reduceBridgeProjectSync(state, { kind: 'bridge_session', session: 'ready' });
    expect(step.action).toEqual({ kind: 'none' });
    expect(foreignProgram(step.state)).not.toBeNull();
  });

  it('keeps updating its own project', () => {
    const { last } = run([
      { kind: 'project_opened', now: T, projectId: 'p1' },
      recording('p1', 'Show'),
      { kind: 'answer', result: { kind: 'ack' } },
      { kind: 'document_changed', now: T + 1 },
    ]);
    expect(last).toMatchObject({ kind: 'send_update' });
  });

  it('forgets the recording when Bridge is lost', () => {
    const { state } = run([recording('p1', 'Show'), { kind: 'bridge_lost' }]);
    expect(state.bridgeRecording).toBe(false);
  });
});
