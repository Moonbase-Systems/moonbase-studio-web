import type { BridgeConnectionState } from '../application/bridge-connection';
import type {
  AudioLevels,
  ClientFrame,
  DirectorStatePayload,
  ErrorCode,
  OverlayVoiceEnded,
  ScreenPickedPayload,
  ScreenPickTarget,
} from '../models/bridge/contract.generated';
import type { PortResult } from './result';

/** Commands Studio may send after the handshake. `hello` belongs to the client itself. */
export type BridgeCommandType = Exclude<ClientFrame['type'], 'hello'>;

export type BridgeCommandPayload<T extends BridgeCommandType> = Extract<ClientFrame, { type: T }>['payload'];

export type BridgeCommandError =
  /** Bridge answered `error`. */
  | { kind: 'rejected'; code: ErrorCode; message: string; details?: Record<string, unknown> }
  /** No `ack` or `error` within the timeout. */
  | { kind: 'timeout' }
  /** The handshake is not done, or the socket dropped before the answer. */
  | { kind: 'not-connected' };

/**
 * Connection to the local Bridge process.
 *
 * Implementations discover Bridge, run the handshake, and reconnect on their own.
 * The state is session state, never part of the project document (ADR-010).
 */
export type BridgeClient = {
  /** Starts probing. Calling it twice does nothing. */
  start(): void;
  /** Closes the socket and cancels timers. */
  stop(): void;
  getState(): BridgeConnectionState;
  subscribe(listener: (state: BridgeConnectionState) => void): () => void;
  /**
   * Readings of `audio.levels`, about 15 times a second. They bypass the connection state: a
   * state change wakes every Bridge computed in the workspace. Delivered only while connected.
   */
  subscribeAudioLevels(listener: (levels: AudioLevels) => void): () => void;
  /**
   * `overlay.voice.ended`, when Bridge's overlay voice stops. Like the levels it bypasses the
   * connection state and is delivered only while connected.
   */
  subscribeVoiceEnded(listener: (ended: OverlayVoiceEnded) => void): () => void;
  /**
   * `director.state`, up to 5 times a second. Like the levels it bypasses the connection state and is
   * delivered only while connected. Bridge repeats the newest one after each handshake.
   */
  subscribeDirectorState(listener: (state: DirectorStatePayload) => void): () => void;
  /**
   * `screen.pick`: the system dialog of Linux. Resolves with the `screen.picked` that answers this
   * command, which can take minutes. It has no time limit: a lost connection ends the wait.
   */
  pickScreen(target: ScreenPickTarget): Promise<PortResult<ScreenPickedPayload, BridgeCommandError>>;
  /** Resolves on `ack`. The effect of the command arrives later as an event. */
  send<T extends BridgeCommandType>(
    type: T,
    payload: BridgeCommandPayload<T>,
  ): Promise<PortResult<void, BridgeCommandError>>;
};
