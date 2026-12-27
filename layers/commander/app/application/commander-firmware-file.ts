import { readUpdateFile, UpdateFileError } from '@moonbase/commander-protocol';

import type { CommanderFirmware } from '../models/commander-update.domain';
import { toFirmware } from './commander-messages';

export const FIRMWARE_FILE_ENDING = '.mbfw';

/** The images of an update file, or `null` when it is something else or not whole. */
export const readFirmwareFile = (file: Uint8Array): CommanderFirmware[] | null => {
  try {
    return readUpdateFile(file).images.map(toFirmware);
  } catch (error) {
    if (error instanceof UpdateFileError) {
      return null;
    }
    throw error;
  }
};
