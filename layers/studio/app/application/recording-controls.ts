import type { RecordingState, RecordingStatePayload, SessionState } from '../models/bridge/contract.generated';
import { isRecordingBusy } from './bridge-connection';

/** Recording command waiting for its answer. The buttons wait, the state still comes from Bridge. */
export type PendingRecordingCommand = 'start' | 'stop' | null;

/**
 * What the Record button and the recording status show.
 *
 * `bridge`: Bridge writes Program and its mix to a file in its own folder. `local`: the browser
 * records the edited scene (`useStudioRecording`). Both exist, and they are different recordings.
 */
export type RecordingControls = {
  /** Which recorder the Record button of the transport control belongs to. */
  target: 'bridge' | 'local';
  /** Bridge holds a file open (`starting`, `recording` or `stopping`). */
  active: boolean;
  /** What Bridge reports, `idle` before its first report. */
  status: RecordingState;
  canStart: boolean;
  canStop: boolean;
  /**
   * The transport control has no Record button (a stream is on), so Studio offers its own Start.
   * Never set while the transport control already offers Record.
   */
  showStart: boolean;
};

/**
 * Buttons for the recording from the states Bridge reports.
 *
 * Each `can*` follows `recording.start` and `recording.stop` in `moonbase-bridge/docs/contract.md`.
 * Nothing here predicts the effect of a click.
 *
 * Without the `recording` flag (no Bridge, an older Bridge, a simulated output) the Record button
 * stays the local recorder, as before. A local recording that is already running keeps its
 * controls until it stops, even when Bridge connects meanwhile.
 */
export const recordingControls = (input: {
  /** Bridge advertises the `recording` feature. */
  canRecord: boolean;
  session: SessionState | null;
  recording: Pick<RecordingStatePayload, 'state'> | null;
  /** Bridge has this tab's document. */
  inSync: boolean;
  /** The browser recorder is preparing, recording, paused or finalizing. */
  localActive: boolean;
  /** The stream is on, so the transport control shows Pause and Stop instead of Record. */
  streamActive: boolean;
  pending: PendingRecordingCommand;
}): RecordingControls => {
  const status = input.recording?.state ?? 'idle';
  const active = input.canRecord && isRecordingBusy({ state: status });
  const target = input.canRecord && !input.localActive ? 'bridge' : 'local';
  const bridge = target === 'bridge';
  const waiting = input.pending !== null;
  const loaded = input.session === 'ready' || input.session === 'running' || input.session === 'stopping';

  const canStart = bridge && !waiting && input.inSync && loaded && (status === 'idle' || status === 'error');
  return {
    target,
    active,
    status,
    canStart,
    canStop: bridge && !waiting && (status === 'starting' || status === 'recording'),
    showStart: bridge && input.streamActive && !active,
  };
};
