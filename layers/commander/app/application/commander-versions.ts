import type { CommanderDevice, CommanderModule } from '../models/commander-device.domain';
import type { CommanderBuild, CommanderModuleVersion } from '../models/commander-versions.domain';
import { placesOf } from './commander-places';
import { compareVersions } from './commander-update';

/** One module as the view of the software shows it. */
export type CommanderVersionRow = {
  module: CommanderModule;
  firmware: string;
  /** `null`: a device without the message about versions, so nobody knows. */
  due: boolean | null;
  /** The version `core` needs. */
  needed: string | null;
  version: CommanderModuleVersion | null;
  /** Modules that sit in this bay. */
  inside: number;
};

/** The set from left to right. A bay comes before the modules in it. */
export const versionRows = ({ modules, versions }: Pick<CommanderDevice, 'modules' | 'versions'>) =>
  placesOf(modules).flatMap(({ module, inside }) =>
    [module, ...inside].map((item): CommanderVersionRow => {
      const version = versions?.modules.find(({ uid }) => uid === item.uid) ?? null;
      const firmware = version?.firmware ?? item.firmware;
      const needed = version?.needed ?? null;
      return {
        module: item,
        firmware,
        due: version && needed !== null && compareVersions(firmware, needed) < 0,
        needed,
        version,
        inside: item === module ? inside.length : 0,
      };
    }),
  );

/** The version that all the modules that are not due share, or `null` when they differ. */
export const commonFirmware = (rows: readonly CommanderVersionRow[]): string | null => {
  const [first, ...others] = new Set(rows.filter(({ due }) => !due).map(({ firmware }) => firmware));
  return others.length === 0 ? (first ?? null) : null;
};

/** The UID in groups of four, as people read it aloud. */
export const serialText = (uid: string): string => (uid.toUpperCase().match(/.{1,4}/g) ?? []).join('-');

const two = (value: number) => String(value).padStart(2, '0');

/** Day, month and year in UTC, so two people read the same build alike. */
export const dayText = (seconds: number): string => {
  const date = new Date(seconds * 1000);
  return `${two(date.getUTCDate())}.${two(date.getUTCMonth() + 1)}.${date.getUTCFullYear()}`;
};

export const buildText = ({ commit, time, modified }: CommanderBuild): string =>
  [`${commit}${modified ? '+' : ''}`, ...(time === null ? [] : [dayText(time)])].join(' · ');
