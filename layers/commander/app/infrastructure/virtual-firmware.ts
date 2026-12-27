import type { CommanderModule } from '../models/commander-device.domain';
import type { CommanderFirmware } from '../models/commander-update.domain';

const BYTES = 60_000;

/** An update for the virtual set, one version up. It has no program in it and no real signature. */
export const createVirtualFirmware = (modules: readonly CommanderModule[]): CommanderFirmware[] =>
  [...new Map(modules.map(({ type, firmware }) => [type, firmware]))].map(([type, firmware]) => {
    const [major = 0, minor = 0] = firmware.split('.').map(Number);
    return {
      type,
      version: `${major}.${minor + 1}.0`,
      oldest: firmware,
      signature: new Uint8Array(64),
      content: new Uint8Array(BYTES),
    };
  });
