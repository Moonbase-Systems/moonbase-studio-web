import type { RtmpState, SessionState } from '../models/bridge/contract.generated';

/** Stream command waiting for its answer. The buttons wait, the state still comes from Bridge. */
export type PendingStreamCommand = 'start' | 'stop' | 'pause' | 'resume' | null;

/** What the transport control shows for the Bridge stream. */
export type StreamControls = {
  /** Bridge runs the program, so the transport control belongs to the stream, not to recording. */
  active: boolean;
  /** The three states the shared transport control knows. */
  transport: 'idle' | 'live' | 'paused';
  /** Status word: what Bridge reports, in more detail than `transport`. */
  status: 'idle' | 'connecting' | 'live' | 'paused' | 'error' | 'stopping';
  canStart: boolean;
  canPause: boolean;
  canResume: boolean;
  canStop: boolean;
};

/**
 * Buttons for the stream from the session and RTMP state Bridge reports.
 *
 * Each `can*` follows the valid commands in `moonbase-bridge/docs/contract.md`. Nothing here
 * predicts the effect of a click: the state changes when Bridge says so.
 */
export const streamControls = (input: {
  session: SessionState | null;
  rtmp: RtmpState | null;
  /** Bridge can publish: an encoder, or `--simulate-output`. */
  canPublish: boolean;
  /** Bridge has this tab's document. */
  inSync: boolean;
  pending: PendingStreamCommand;
}): StreamControls => {
  const { session, rtmp, pending } = input;
  const waiting = pending !== null;
  const running = session === 'running';
  const stopping = session === 'stopping';

  const status: StreamControls['status'] = stopping
    ? 'stopping'
    : running
      ? rtmp === 'live'
        ? 'live'
        : rtmp === 'paused'
          ? 'paused'
          : rtmp === 'error'
            ? 'error'
            : 'connecting'
      : 'idle';

  const transport: StreamControls['transport'] =
    status === 'idle' ? 'idle' : status === 'paused' || status === 'error' ? 'paused' : 'live';

  return {
    active: running || stopping,
    transport,
    status,
    canStart: !waiting && input.canPublish && input.inSync && session === 'ready' && (rtmp ?? 'idle') === 'idle',
    canPause: !waiting && running && rtmp === 'live',
    canResume: !waiting && running && (rtmp === 'paused' || rtmp === 'error'),
    canStop: !waiting && running,
  };
};
