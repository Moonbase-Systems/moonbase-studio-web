import type { RtmpState, SessionState } from '../models/bridge/contract.generated';

/** Stream command waiting for its answer. The buttons wait, the state still comes from Bridge. */
export type PendingStreamCommand = 'start' | 'stop' | 'resume' | null;

/**
 * What the transport control shows for the Bridge stream.
 *
 * Studio does not pause a stream: `stream.pause` disconnects RTMP, and Twitch or YouTube then end
 * the broadcast for viewers. Resume stays, to retry after an RTMP error, and for an RTMP pause
 * another client caused.
 */
export type StreamControls = {
  /** Bridge runs the program, so the transport control belongs to the stream, not to recording. */
  active: boolean;
  /** The three states the shared transport control knows. */
  transport: 'idle' | 'live' | 'paused';
  /** Status word: what Bridge reports, in more detail than `transport`. */
  status: 'idle' | 'connecting' | 'live' | 'paused' | 'error' | 'stopping';
  canStart: boolean;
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
  /** The document has a usable RTMP destination (`streamSettingsIssue` is `null`). */
  configured: boolean;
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
    canStart:
      !waiting &&
      input.canPublish &&
      input.inSync &&
      input.configured &&
      session === 'ready' &&
      (rtmp ?? 'idle') === 'idle',
    canResume: !waiting && running && (rtmp === 'paused' || rtmp === 'error'),
    canStop: !waiting && running,
  };
};
