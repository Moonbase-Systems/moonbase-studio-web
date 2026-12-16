import type { ErrorCode, SessionState } from '../models/bridge/contract.generated';

/**
 * Keeps the project document Bridge executes equal to the one open in this tab.
 *
 * Studio sends the whole document: `session.load` when Bridge has another one, then
 * `project.update` after every committed change. Undo does not travel, the resulting document
 * does. One command is in flight at a time. Changes made while it is in flight collapse into one
 * send of the newest document.
 *
 * Revisions grow monotonically and start from the current time in microseconds, so a reloaded
 * tab does not reuse the revision of an earlier document. Editing one Bridge from two tabs is not
 * supported: the tab that edits last wins.
 *
 * Pure reducer. The adapter serializes the document when an action asks for it.
 */
export type BridgeProjectSyncState = {
  /** Bridge is connected and the snapshot arrived. */
  connected: boolean;
  /** Revision of the document open in this tab. `null` when no project is open. */
  local: number | null;
  /** `project.id` open in this tab. */
  localProjectId: string | null;
  /** Project Bridge has loaded, from `session.state` (contract 1.3). `null` when unknown. */
  bridgeProject: { id: string; name: string | null } | null;
  /** Revision Bridge has loaded, as far as this tab knows. */
  bridge: number | null;
  /** Bridge session state from the snapshot and later events. */
  bridgeSession: SessionState | null;
  /**
   * Bridge holds a recording file open (`recording.state` is `starting`, `recording` or `stopping`).
   * It refuses another project then, as it does while on air.
   */
  bridgeRecording: boolean;
  /** Command waiting for its answer. */
  inFlight: { kind: 'load' | 'update'; revision: number } | null;
  /** Bridge refused the document. Nothing is retried until the next change. */
  refused: SyncRefusal | null;
  /** Bridge was busy (`invalid_state`). Retried when its session state allows it. */
  waitingForBridge: boolean;
};

export type SyncRefusal =
  | { kind: 'invalid_project'; revision: number; message: string; details?: Record<string, unknown> }
  /** Bridge does not read this document format. */
  | { kind: 'unsupported_format'; formatVersion: number; supported: number[] }
  /** The serialized document is above the frame limit. */
  | { kind: 'too_large'; bytes: number };

export type BridgeProjectSyncEvent =
  /** Handshake finished and the snapshot `session.state` arrived. */
  | {
      kind: 'bridge_ready';
      session: SessionState;
      revision: number | null;
      /** `capabilities.projectFormatVersions`. Absent from a 1.0 Bridge. */
      formats: number[] | undefined;
      formatVersion: number;
      now: number;
      project?: BridgeProjectRef | null;
      recording?: boolean;
    }
  /**
   * A later `session.state` event, or a change of the recording. Its revision is not compared, so
   * another tab does not cause a reload. `recording` left out keeps what the reducer knows.
   */
  | { kind: 'bridge_session'; session: SessionState; project?: BridgeProjectRef | null; recording?: boolean }
  | { kind: 'bridge_lost' }
  /**
   * A project was opened or created in this tab. `revision` is set when the tab restored its
   * working copy: Bridge may already run exactly that document.
   */
  | { kind: 'project_opened'; now: number; projectId: string; revision?: number | null }
  | { kind: 'project_closed' }
  /** The persistable part of the document changed (edit, undo, redo). */
  | { kind: 'document_changed'; now: number }
  | { kind: 'answer'; result: SyncAnswer }
  | { kind: 'too_large'; bytes: number };

/** The project Bridge reports in `session.state`. */
export type BridgeProjectRef = { id: string; name: string | null };

export type SyncAnswer =
  | { kind: 'ack' }
  | { kind: 'rejected'; code: ErrorCode; message: string; details?: Record<string, unknown> }
  | { kind: 'timeout' }
  | { kind: 'not-connected' };

export type BridgeProjectSyncAction =
  | { kind: 'none' }
  | { kind: 'send_load'; revision: number }
  | { kind: 'send_update'; baseRevision: number; revision: number };

export type BridgeProjectSyncStep = { state: BridgeProjectSyncState; action: BridgeProjectSyncAction };

export const createBridgeProjectSyncState = (): BridgeProjectSyncState => ({
  connected: false,
  local: null,
  localProjectId: null,
  bridgeProject: null,
  bridge: null,
  bridgeSession: null,
  bridgeRecording: false,
  inFlight: null,
  refused: null,
  waitingForBridge: false,
});

/** Microseconds since the epoch, below `Number.MAX_SAFE_INTEGER` until the year 2255. */
const revisionAt = (nowMs: number): number => Math.floor(nowMs) * 1000;

const nextRevision = (state: BridgeProjectSyncState, nowMs: number): number =>
  Math.max(revisionAt(nowMs), (state.local ?? 0) + 1, (state.bridge ?? 0) + 1);

const NONE: BridgeProjectSyncAction = { kind: 'none' };

/** Bridge accepts `session.load` only outside a running program. */
const canLoad = (session: SessionState | null): boolean =>
  session === 'connected' || session === 'ready' || session === 'error';

const canUpdate = (session: SessionState | null): boolean =>
  session === 'ready' || session === 'running' || session === 'stopping';

/**
 * Bridge is on air, or records, with a project other than the one open in this tab.
 *
 * The tab must not replace a running program with its own document, and Bridge would refuse it
 * while a file is open (`invalid_state`). It waits until the stream stops and the recording ends,
 * then loads its document as usual.
 */
export const foreignProgram = (state: BridgeProjectSyncState): BridgeProjectRef | null => {
  const onAir = state.bridgeSession === 'running' || state.bridgeSession === 'stopping' || state.bridgeRecording;
  const other = state.bridgeProject;
  if (!onAir || !other || state.localProjectId === null || other.id === state.localProjectId) {
    return null;
  }
  return other;
};

/**
 * Sends the open document if Bridge does not have it and nothing is in flight.
 *
 * A running Bridge refuses `session.load`, so a tab reloaded during a stream sends its document
 * as `project.update` on top of the revision Bridge reports.
 */
const sync = (state: BridgeProjectSyncState): BridgeProjectSyncStep => {
  const { local, bridge } = state;
  if (!state.connected || local === null || state.inFlight || state.refused?.kind === 'unsupported_format') {
    return { state, action: NONE };
  }
  if (state.refused?.kind === 'invalid_project' && state.refused.revision === local) {
    return { state, action: NONE };
  }
  if (state.refused?.kind === 'too_large') {
    return { state, action: NONE };
  }
  if (bridge === local) {
    return { state, action: NONE };
  }
  if (foreignProgram(state)) {
    return { state: { ...state, waitingForBridge: true }, action: NONE };
  }
  if (bridge !== null && canUpdate(state.bridgeSession)) {
    return {
      state: { ...state, waitingForBridge: false, inFlight: { kind: 'update', revision: local } },
      action: { kind: 'send_update', baseRevision: bridge, revision: local },
    };
  }
  if (canLoad(state.bridgeSession)) {
    return {
      state: { ...state, waitingForBridge: false, inFlight: { kind: 'load', revision: local } },
      action: { kind: 'send_load', revision: local },
    };
  }
  return { state: { ...state, waitingForBridge: true }, action: NONE };
};

const onAnswer = (state: BridgeProjectSyncState, result: SyncAnswer): BridgeProjectSyncStep => {
  const sent = state.inFlight;
  if (!sent) {
    return { state, action: NONE };
  }
  const settled = { ...state, inFlight: null };
  switch (result.kind) {
    case 'ack': {
      // An accepted `session.load` always ends in `ready`. Its `session.state` may still be on the way.
      const bridgeSession = sent.kind === 'load' ? 'ready' : settled.bridgeSession;
      // Bridge now holds this tab's project. Its `session.state` may still be on the way.
      const bridgeProject =
        settled.localProjectId === null
          ? settled.bridgeProject
          : {
              id: settled.localProjectId,
              name: settled.bridgeProject?.id === settled.localProjectId ? settled.bridgeProject.name : null,
            };
      return sync({ ...settled, bridge: sent.revision, bridgeSession, bridgeProject, refused: null });
    }
    case 'rejected':
      switch (result.code) {
        case 'revision_conflict':
          // Another tab or a restart moved Bridge on. Load this tab's document instead.
          return sync({ ...settled, bridge: null });
        case 'invalid_project': {
          const details = result.details;
          const supported = details?.supported;
          const formatVersion = details?.formatVersion;
          if (Array.isArray(supported) && typeof formatVersion === 'number') {
            return {
              state: {
                ...settled,
                refused: {
                  kind: 'unsupported_format',
                  formatVersion,
                  supported: supported.filter((value): value is number => typeof value === 'number'),
                },
              },
              action: NONE,
            };
          }
          return sync({
            ...settled,
            refused: { kind: 'invalid_project', revision: sent.revision, message: result.message, details },
          });
        }
        case 'invalid_state':
          return { state: { ...settled, waitingForBridge: true }, action: NONE };
        default:
          return { state: settled, action: NONE };
      }
    case 'timeout':
      // The command may have landed. The next send uses the last confirmed revision and a
      // conflict, if any, falls back to `session.load`.
      return sync(settled);
    case 'not-connected':
      return { state: settled, action: NONE };
  }
};

export const reduceBridgeProjectSync = (
  state: BridgeProjectSyncState,
  event: BridgeProjectSyncEvent,
): BridgeProjectSyncStep => {
  switch (event.kind) {
    case 'bridge_ready': {
      const unsupported =
        event.formats !== undefined && !event.formats.includes(event.formatVersion)
          ? ({ kind: 'unsupported_format', formatVersion: event.formatVersion, supported: event.formats } as const)
          : null;
      const next: BridgeProjectSyncState = {
        ...state,
        connected: true,
        bridge: event.revision,
        bridgeSession: event.session,
        bridgeProject: event.project ?? null,
        bridgeRecording: event.recording ?? false,
        inFlight: null,
        waitingForBridge: false,
        // A new connection may be a newer Bridge: a refusal from the old one is not kept. Only the
        // size limit stays, because it does not depend on Bridge.
        refused: unsupported ?? (state.refused?.kind === 'too_large' ? state.refused : null),
      };
      if (next.local !== null && next.bridge !== null && next.local < next.bridge) {
        // A revision from an earlier tab is higher than this one. Move past it.
        next.local = nextRevision(next, event.now);
      }
      return sync(next);
    }
    case 'bridge_session': {
      const next = {
        ...state,
        bridgeSession: event.session,
        bridgeProject: event.project === undefined ? state.bridgeProject : event.project,
        bridgeRecording: event.recording ?? state.bridgeRecording,
      };
      return state.waitingForBridge ? sync(next) : { state: next, action: NONE };
    }
    case 'bridge_lost':
      return {
        state: {
          ...state,
          connected: false,
          bridge: null,
          bridgeSession: null,
          bridgeProject: null,
          bridgeRecording: false,
          inFlight: null,
        },
        action: NONE,
      };
    case 'project_opened': {
      const restored = event.revision ?? null;
      // A reload right after an edit restores a copy older than the one Bridge runs. Bridge takes
      // only a higher revision, so move past it, as `bridge_ready` does when Bridge comes second.
      const behind = restored !== null && state.bridge !== null && restored < state.bridge;
      const local = restored === null || behind ? nextRevision(state, event.now) : restored;
      return sync({ ...state, local, localProjectId: event.projectId, refused: null });
    }
    case 'project_closed':
      return { state: { ...state, local: null, localProjectId: null }, action: NONE };
    case 'document_changed': {
      if (state.local === null) {
        return { state, action: NONE };
      }
      const refused = state.refused?.kind === 'unsupported_format' ? state.refused : null;
      const next = { ...state, local: nextRevision(state, event.now), refused };
      // While a command is in flight, `sync` waits. The answer sends the newest document.
      return sync(next);
    }
    case 'answer':
      return onAnswer(state, event.result);
    case 'too_large':
      return {
        state: { ...state, inFlight: null, refused: { kind: 'too_large', bytes: event.bytes } },
        action: NONE,
      };
  }
};

/** Whether Bridge executes the document open in this tab. */
export const isProjectInSync = (state: BridgeProjectSyncState): boolean =>
  state.connected && state.local !== null && state.local === state.bridge && state.inFlight === null;
