import type { CommanderDevice } from './commander-device.domain';

export type CommanderFailure =
  /** The person closed the browser's list of ports. */
  | 'cancelled'
  /** Another tab or program holds the port. */
  | 'port-busy'
  /** The port opened, but nothing on it speaks the protocol. */
  | 'no-answer'
  /** The cable is out or the device stopped answering. */
  | 'lost'
  | 'failed';

export type CommanderConnectionState =
  | { status: 'idle' }
  | { status: 'connecting' }
  | { status: 'connected'; device: CommanderDevice }
  /** The device speaks another version of the protocol. The link stays open for an update. */
  | {
      status: 'incompatible';
      uid: string;
      type: 'core' | 'deck';
      name: string;
      firmware: string;
      protocol: number;
    }
  | { status: 'failed'; reason: CommanderFailure };
