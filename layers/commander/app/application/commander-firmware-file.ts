import { readReleaseNotes, readUpdateFile, UpdateFileError } from '@moonbase/commander-protocol';

import type { CommanderUpdateFile } from '../models/commander-update.domain';
import { toFirmware, toRelease } from './commander-messages';

export const FIRMWARE_FILE_ENDING = '.mbfw';

/** The images of an update file and its list of changes, or `null` when it is something else or not whole. */
export const readFirmwareFile = (file: Uint8Array): CommanderUpdateFile | null => {
  try {
    const { images, notes } = readUpdateFile(file);
    return { firmwares: images.map(toFirmware), release: notes ? toRelease(notes, readReleaseNotes(notes)) : null };
  } catch (error) {
    if (error instanceof UpdateFileError) {
      return null;
    }
    throw error;
  }
};
