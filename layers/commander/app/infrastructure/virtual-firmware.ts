import { create, toBinary } from '@bufbuild/protobuf';
import { ReleaseNotesSchema } from '@moonbase/commander-protocol';

import { fromRelease, toRelease } from '../application/commander-messages';
import type { CommanderModule } from '../models/commander-device.domain';
import type { CommanderRelease, CommanderUpdateFile } from '../models/commander-update.domain';

const BYTES = 60_000;

const NOTES = [
  {
    titlePl: 'Aktualizacja próbna',
    titleEn: 'Trial update',
    textPl: 'Nie ma w niej programu. Pokazuje przebieg aktualizacji.',
    textEn: 'There is no program in it. It shows how an update goes.',
  },
];

const createVirtualRelease = (version: string, oldest: string): CommanderRelease => {
  const signature = new Uint8Array(64);
  const about = fromRelease({ version, oldest, notes: [], signature, content: new Uint8Array() });
  const { fwVersion, oldestAllowed } = about;
  const list = create(ReleaseNotesSchema, { fwVersion, oldestAllowed, notes: NOTES });
  return toRelease({ ...about, content: toBinary(ReleaseNotesSchema, list) }, list);
};

/** An update for the virtual set, one version up. It has no program in it and no real signature. */
export const createVirtualFirmware = (modules: readonly CommanderModule[]): CommanderUpdateFile => {
  const firmwares = [...new Map(modules.map(({ type, firmware }) => [type, firmware]))].map(([type, firmware]) => {
    const [major = 0, minor = 0] = firmware.split('.').map(Number);
    return {
      type,
      version: `${major}.${minor + 1}.0`,
      oldest: firmware,
      signature: new Uint8Array(64),
      content: new Uint8Array(BYTES),
    };
  });
  const core = firmwares.find(({ type }) => type === 'core');
  return { firmwares, release: core ? createVirtualRelease(core.version, core.oldest) : null };
};
