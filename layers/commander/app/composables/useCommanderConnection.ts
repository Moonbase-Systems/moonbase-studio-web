import type { VirtualCommander } from '@moonbase/commander-protocol/virtual';
import { onScopeDispose, shallowRef } from 'vue';

import { browserKeyring } from '../infrastructure/browser-keyring';
import { createMemoryKeyring } from '../infrastructure/memory-keyring';
import { speakEnglish } from '../infrastructure/virtual-set';
import { createVirtualTransport } from '../infrastructure/virtual-transport';
import { createWebLockOwnership } from '../infrastructure/web-lock-ownership';
import { browserSerial, createWebSerialTransport, type SerialPortLike } from '../infrastructure/web-serial-transport';
import type { CommanderOwnership } from '../ports/commander-ownership';
import { useCommanderStore } from '../store/commander.store';
import { useCommanderAccessStore } from '../store/commander-access.store';

/** The set that lives in this page, while it is connected. */
const virtualDevice = shallowRef<VirtualCommander | null>(null);
/** The port of the cable, so a taken Commander can come back without the browser's list. */
let lastPort: SerialPortLike | null = null;
/** The person disconnected it, so it must not connect by itself. */
let letGo = false;

/** The virtual set belongs to this page, so no other tab can want it. */
const own: CommanderOwnership = { claim: () => Promise.resolve(true), release: () => undefined };

let shared: CommanderOwnership | null = null;
const cableOwnership = () => (shared ??= createWebLockOwnership(navigator.locks));

/** The ways to a Commander: the cable and the virtual set. */
export function useCommanderConnection() {
  const commander = useCommanderStore();
  const access = useCommanderAccessStore();
  const serial = browserSerial();

  const connectPort = (pick: () => Promise<SerialPortLike>, take = false) => {
    letGo = false;
    virtualDevice.value = null;
    access.keepIn(browserKeyring);
    const transport = createWebSerialTransport(async () => (lastPort = await pick()));
    return commander.connect(transport, cableOwnership(), { take });
  };

  /** Shows the browser's list of ports. Call it from a click. */
  async function connectCable() {
    if (serial) {
      await connectPort(() => serial.requestPort());
    }
  }

  /** Takes the Commander from another tab. */
  async function takeOver() {
    const port = lastPort ?? (await serial?.getPorts())?.[0];
    if (serial) {
      await connectPort(() => (port ? Promise.resolve(port) : serial.requestPort()), true);
    }
  }

  /** The virtual set speaks the language of Studio. */
  async function connectVirtual(language: string) {
    const { VirtualCommander: Device } = await import('@moonbase/commander-protocol/virtual');
    const device = new Device();
    if (language !== 'pl') {
      speakEnglish(device);
    }
    letGo = true;
    await commander.disconnect();
    access.keepIn(createMemoryKeyring());
    await commander.connect(createVirtualTransport(device), own);
    virtualDevice.value = device;
  }

  async function disconnect() {
    letGo = true;
    await commander.disconnect();
    virtualDevice.value = null;
  }

  return { hasCable: serial !== null, virtualDevice, connectCable, takeOver, connectVirtual, disconnect };
}

/** Connects by itself to a cable the person has allowed before: at the start, and when it is plugged in again. */
export function useCommanderAutoConnect(): void {
  const serial = browserSerial();
  if (!serial) {
    return;
  }
  const commander = useCommanderStore();
  const access = useCommanderAccessStore();
  const connect = async () => {
    const [port] = await serial.getPorts();
    const { status } = commander;
    if (port && !letGo && commander.otherTab === null && (status === 'idle' || status === 'failed')) {
      access.keepIn(browserKeyring);
      const transport = createWebSerialTransport(() => Promise.resolve((lastPort = port)));
      await commander.connect(transport, cableOwnership());
    }
  };
  const onPlug = () => void connect();
  serial.addEventListener('connect', onPlug);
  onScopeDispose(() => serial.removeEventListener('connect', onPlug));
  void connect();
}
