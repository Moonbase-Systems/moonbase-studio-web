import { type CommanderTransport, CommanderTransportError } from '../ports/commander-transport';

/** The parts of Web Serial that Studio uses. TypeScript has no types for it. */
export type SerialPortLike = {
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
};

export type SerialLike = {
  /** Shows the browser's list. It needs a click of the person. */
  requestPort(): Promise<SerialPortLike>;
  /** The ports this page may open without asking again. */
  getPorts(): Promise<SerialPortLike[]>;
  /** `connect`: an allowed port was plugged in. */
  addEventListener(type: 'connect', listener: () => void): void;
  removeEventListener(type: 'connect', listener: () => void): void;
};

/** `null` in a browser without Web Serial (Firefox, Safari) and on the server. */
export const browserSerial = (): SerialLike | null =>
  typeof navigator !== 'undefined' && 'serial' in navigator ? (navigator as { serial: SerialLike }).serial : null;

const errorName = (error: unknown): string => (error instanceof Error ? error.name : '');

/** The USB cable. The baud rate means nothing on USB, but the browser wants one. */
export const createWebSerialTransport = (pickPort: () => Promise<SerialPortLike>): CommanderTransport => ({
  open: async ({ onBytes, onLost }) => {
    let port: SerialPortLike;
    try {
      port = await pickPort();
    } catch (error) {
      throw new CommanderTransportError(errorName(error) === 'NotFoundError' ? 'cancelled' : 'failed');
    }
    try {
      await port.open({ baudRate: 115200 });
    } catch (error) {
      // InvalidStateError: this page has it open. NetworkError: the system refused, so another program has it.
      throw new CommanderTransportError(
        ['InvalidStateError', 'NetworkError'].includes(errorName(error)) ? 'port-busy' : 'failed',
      );
    }
    const reader = port.readable?.getReader();
    const writer = port.writable?.getWriter();
    if (!reader || !writer) {
      await port.close();
      throw new CommanderTransportError('failed');
    }

    let open = true;
    const lose = () => {
      if (open) {
        open = false;
        onLost();
      }
    };
    void (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) {
            break;
          }
          onBytes(value);
        }
      } catch {
        // The cable is out: the same end as a closed stream.
      }
      lose();
    })();

    return {
      write: (frame) => {
        writer.write(frame).catch(lose);
      },
      close: async () => {
        open = false;
        // After a lost cable each of these fails, and the port has to be let go all the same.
        await reader.cancel().catch(() => {});
        reader.releaseLock();
        await writer.close().catch(() => {});
        writer.releaseLock();
        await port.close().catch(() => {});
      },
    };
  },
});
