import type { BridgeConnectionState } from '../application/bridge-connection';
import type { ClientFrame, ErrorCode } from '../models/bridge/contract.generated';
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
  /** Resolves on `ack`. The effect of the command arrives later as an event. */
  send<T extends BridgeCommandType>(
    type: T,
    payload: BridgeCommandPayload<T>,
  ): Promise<PortResult<void, BridgeCommandError>>;
};
