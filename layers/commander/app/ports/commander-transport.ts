import type { CommanderFailure } from '../models/commander-connection.domain';

/** An open way to one device. It carries bytes and knows nothing of the protocol. */
export type CommanderWire = {
  write(frame: Uint8Array): void;
  close(): Promise<void>;
};

export type CommanderWireHandlers = {
  /** Bytes in any pieces. */
  onBytes(chunk: Uint8Array): void;
  /** The way is gone. Not called after `close`. */
  onLost(): void;
};

export type CommanderTransport = {
  open(handlers: CommanderWireHandlers): Promise<CommanderWire>;
};

export class CommanderTransportError extends Error {
  constructor(readonly reason: CommanderFailure) {
    super(reason);
    this.name = 'CommanderTransportError';
  }
}
