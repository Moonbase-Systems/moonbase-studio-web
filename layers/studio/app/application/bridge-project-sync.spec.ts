import { describe, expect, it } from 'vitest';

import {
  type BridgeProjectSyncEvent,
  type BridgeProjectSyncState,
  createBridgeProjectSyncState,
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
    const { state, last } = run([{ kind: 'project_opened', now: T }, ready()]);
    expect(last).toEqual({ kind: 'send_load', revision: T * 1000 });
    expect(state.inFlight).toEqual({ kind: 'load', revision: T * 1000 });
  });

  it('loads when a project opens while connected', () => {
    const { last } = run([ready(), { kind: 'project_opened', now: T + 5 }]);
    expect(last).toEqual({ kind: 'send_load', revision: (T + 5) * 1000 });
  });

  it('sends nothing without a project or without Bridge', () => {
    expect(run([ready()]).last).toEqual({ kind: 'none' });
    expect(run([{ kind: 'project_opened', now: T }]).last).toEqual({ kind: 'none' });
  });

  it('updates on top of the confirmed revision after a change', () => {
    const { state, last } = run([
      { kind: 'project_opened', now: T },
      ready(),
      ack,
      { kind: 'document_changed', now: T + 1 },
    ]);
    expect(last).toEqual({ kind: 'send_update', baseRevision: T * 1000, revision: (T + 1) * 1000 });
    expect(state.bridge).toBe(T * 1000);
  });

  it('keeps one command in flight and sends only the newest document after the answer', () => {
    const { actions, state } = run([
      { kind: 'project_opened', now: T },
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
    const { state } = run([{ kind: 'project_opened', now: T }, ready(), ack]);
    expect(isProjectInSync(state)).toBe(true);
    expect(isProjectInSync(run([{ kind: 'document_changed', now: T + 1 }], state).state)).toBe(false);
  });

  it('revisions grow even when the clock does not', () => {
    const { state } = run([
      { kind: 'project_opened', now: T },
      { kind: 'document_changed', now: T },
      { kind: 'document_changed', now: T - 10 },
    ]);
    expect(state.local).toBe(T * 1000 + 2);
  });

  it('does not reload when Bridge already has this revision after a reconnect', () => {
    const { state } = run([{ kind: 'project_opened', now: T }, ready(), ack, { kind: 'bridge_lost' }]);
    expect(run([ready(T * 1000, 'ready')], state).last).toEqual({ kind: 'none' });
  });

  it('a revision conflict falls back to session.load', () => {
    const { last } = run([
      { kind: 'project_opened', now: T },
      ready(),
      ack,
      { kind: 'document_changed', now: T + 1 },
      { kind: 'answer', result: { kind: 'rejected', code: 'revision_conflict', message: 'conflict' } },
    ]);
    expect(last).toEqual({ kind: 'send_load', revision: (T + 1) * 1000 });
  });

  it('a session.state from another tab does not trigger a reload', () => {
    const { state } = run([{ kind: 'project_opened', now: T }, ready(), ack]);
    expect(run([{ kind: 'bridge_session', session: 'ready' }], state).last).toEqual({ kind: 'none' });
  });

  it('a tab reloaded during a stream updates on top of the running revision', () => {
    const { last } = run([{ kind: 'project_opened', now: T }, ready(5, 'running')]);
    expect(last).toEqual({ kind: 'send_update', baseRevision: 5, revision: T * 1000 });
  });

  it('moves past a higher revision left by an earlier tab', () => {
    const higher = (T + 60_000) * 1000;
    const { last } = run([{ kind: 'project_opened', now: T }, ready(higher, 'running')]);
    expect(last).toEqual({ kind: 'send_update', baseRevision: higher, revision: higher + 1 });
  });

  it('a refused document waits for the next change', () => {
    const refused = run([
      { kind: 'project_opened', now: T },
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
      { kind: 'project_opened', now: T },
      { kind: 'bridge_ready', session: 'connected', revision: null, formats: [5], formatVersion: 4, now: T },
    ]);
    expect(fromHello.last).toEqual({ kind: 'none' });
    expect(fromHello.state.refused).toEqual({ kind: 'unsupported_format', formatVersion: 4, supported: [5] });
    expect(run([{ kind: 'document_changed', now: T + 1 }], fromHello.state).last).toEqual({ kind: 'none' });

    const updated = run([{ kind: 'bridge_lost' }, ready()], fromHello.state);
    expect(updated.last).toMatchObject({ kind: 'send_load' });

    const fromError = run([
      { kind: 'project_opened', now: T },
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
      { kind: 'project_opened', now: T },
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
      { kind: 'project_opened', now: T },
      ready(),
      ack,
      { kind: 'document_changed', now: T + 1 },
      { kind: 'answer', result: { kind: 'timeout' } },
    ]);
    expect(last).toEqual({ kind: 'send_update', baseRevision: T * 1000, revision: (T + 1) * 1000 });
  });

  it('losing Bridge drops the command in flight, and a closed project stops sending', () => {
    const lost = run([{ kind: 'project_opened', now: T }, ready(), { kind: 'bridge_lost' }]);
    expect(lost.state.inFlight).toBeNull();
    expect(lost.state.connected).toBe(false);

    const closed = run([{ kind: 'project_closed' }, ready()], lost.state);
    expect(closed.last).toEqual({ kind: 'none' });
  });

  it('a document above the frame limit is not sent again until it changes', () => {
    const big = run([{ kind: 'project_opened', now: T }, ready(), { kind: 'too_large', bytes: 20_000_000 }]);
    expect(big.state.refused).toEqual({ kind: 'too_large', bytes: 20_000_000 });
    expect(big.state.inFlight).toBeNull();
    expect(run([{ kind: 'bridge_session', session: 'ready' }], big.state).last).toEqual({ kind: 'none' });
    expect(run([{ kind: 'document_changed', now: T + 1 }], big.state).last).toMatchObject({ kind: 'send_load' });
  });
});
