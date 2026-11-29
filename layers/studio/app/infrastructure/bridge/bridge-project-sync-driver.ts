import {
  type BridgeProjectSyncAction,
  type BridgeProjectSyncEvent,
  type BridgeProjectSyncState,
  createBridgeProjectSyncState,
  reduceBridgeProjectSync,
  type SyncAnswer,
} from '../../application/bridge-project-sync';
import type { ProjectFile } from '../../models/project.domain';
import type { BridgeClient, BridgeCommandError } from '../../ports/bridge-client';
import type { PortResult } from '../../ports/result';

/** Bridge closes the socket for a frame above 16 MiB (`MAX_FRAME_BYTES`). Leave room for the envelope. */
export const MAX_PROJECT_BYTES = 16 * 1024 * 1024 - 4096;

export type BridgeProjectSyncDriver = {
  dispatch(event: BridgeProjectSyncEvent): void;
  getState(): BridgeProjectSyncState;
};

const toAnswer = (result: PortResult<void, BridgeCommandError>): SyncAnswer => {
  if (result.ok) {
    return { kind: 'ack' };
  }
  const { error } = result;
  return error.kind === 'rejected'
    ? { kind: 'rejected', code: error.code, message: error.message, details: error.details }
    : error;
};

/**
 * Runs the sync reducer: serializes the open document when an action asks for it, sends it,
 * and feeds the answer back.
 */
export const createBridgeProjectSyncDriver = (deps: {
  send: BridgeClient['send'];
  /** The document open now, or `null`. Read when a command goes out, so it is always the newest. */
  document: () => ProjectFile | null;
  onState: (state: BridgeProjectSyncState) => void;
  log?: (message: string, detail?: unknown) => void;
}): BridgeProjectSyncDriver => {
  let state = createBridgeProjectSyncState();

  const perform = async (action: BridgeProjectSyncAction): Promise<void> => {
    if (action.kind === 'none') {
      return;
    }
    const file = deps.document();
    if (!file) {
      return;
    }
    const bytes = new TextEncoder().encode(JSON.stringify(file)).byteLength;
    if (bytes > MAX_PROJECT_BYTES) {
      deps.log?.('project is too large for Bridge', { bytes });
      dispatch({ kind: 'too_large', bytes });
      return;
    }
    const result =
      action.kind === 'send_load'
        ? await deps.send('session.load', { revision: action.revision, project: file })
        : await deps.send('project.update', {
            revision: action.revision,
            baseRevision: action.baseRevision,
            project: file,
          });
    if (!result.ok && result.error.kind === 'rejected') {
      deps.log?.(`Bridge refused ${action.kind === 'send_load' ? 'session.load' : 'project.update'}`, result.error);
    }
    dispatch({ kind: 'answer', result: toAnswer(result) });
  };

  const dispatch = (event: BridgeProjectSyncEvent): void => {
    const step = reduceBridgeProjectSync(state, event);
    state = step.state;
    deps.onState(state);
    void perform(step.action);
  };

  return { dispatch, getState: () => state };
};
