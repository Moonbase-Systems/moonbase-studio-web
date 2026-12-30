import type { CommanderDevice } from '../models/commander-device.domain';
import type { CommanderLog } from '../models/commander-versions.domain';
import { buildText, type CommanderVersionRow, dayText, serialText, versionRows } from './commander-versions';

type Translate = (key: string, values?: Record<string, string | number>) => string;

type Programs = { studio: string; bridge: string | null };

/** Where the module stands, in words. */
export const placeText = ({ module }: Pick<CommanderVersionRow, 'module'>, t: Translate): string => {
  if (module.bay) {
    return t(module.bay.slot === 1 ? 'commander.versions.place.rear' : 'commander.versions.place.front');
  }
  return module.edge
    ? t(`commander.versions.place.${module.edge}`, { n: module.position })
    : t('commander.versions.place.middle');
};

/** The one thing that only this type of module has to say. */
export const extraText = (
  { module, version, inside }: CommanderVersionRow,
  batteries: CommanderDevice['batteries'],
  t: Translate,
): string | null => {
  if (version?.fader) {
    return t('commander.versions.extra.fader', version.fader);
  }
  if (version?.radio) {
    return t('commander.versions.extra.radio', { version: version.radio });
  }
  if (module.type === 'bay') {
    return t('commander.versions.extra.bay', { n: inside });
  }
  if (module.type === 'encoder-deck') {
    return t('commander.versions.extra.controls', { encoders: module.encoders, keys: module.keys });
  }
  const charge = batteries[module.uid];
  return module.type === 'deck' && charge !== undefined
    ? t('commander.versions.extra.cell', { percent: charge })
    : null;
};

/** The log in words. `day` is there when the device knew the time. */
export const logEntries = (log: CommanderLog, t: Translate): { label: string; value: string; day: string | null }[] => {
  const line = (name: string, value: string, time: number | null = null) => ({
    label: t(`commander.versions.log.${name}`),
    value,
    day: time === null ? null : dayText(time),
  });
  return [
    line('uptime', t('commander.link.uptimeText', hours(log.uptimeSeconds))),
    line('lastRestart', t(`commander.versions.restart.${log.lastRestart}`), log.lastRestartTime),
    line('faults', String(log.restartsAfterFault)),
    line('rollbacks', String(log.rollbacks)),
    ...(log.lastFailedTest
      ? [line('failedTest', t(`commander.versions.test.${log.lastFailedTest}`), log.lastFailedTestTime)]
      : []),
    // Warnings without a time: the test ran while the device did not know the hour.
    ...(log.hardwareTestTime === null && log.hardwareTestWarnings === 0
      ? []
      : [
          line(
            'hardwareTest',
            t('commander.versions.log.warnings', { n: log.hardwareTestWarnings }),
            log.hardwareTestTime,
          ),
        ]),
  ];
};

const hours = (seconds: number) => ({ h: Math.floor(seconds / 3600), min: Math.floor((seconds % 3600) / 60) });

/** Text for a service request: versions, builds and boards. No session, no passwords, no names of networks. */
export const versionReport = (device: CommanderDevice, programs: Programs, t: Translate): string => {
  const rows = versionRows(device).map((row) => {
    const { module, firmware, version } = row;
    const about = (name: string, value: string | null) =>
      value === null ? null : t(`commander.versions.report.${name}`, { version: value });
    return [
      t(`commander.module.${module.type}`),
      placeText(row, t),
      firmware,
      version?.build ? buildText(version.build) : null,
      module.board > 0 ? `rev${module.board}` : null,
      extraText(row, device.batteries, t),
      about('needed', row.due ? row.needed : null),
      about('previous', version?.previous ?? null),
      about('oldest', version?.oldest ?? null),
      version ? t('commander.versions.report.copy', { n: version.copy }) : null,
      `SN ${serialText(module.uid)}`,
    ]
      .filter((part) => part !== null)
      .join(' · ');
  });
  return [
    t('commander.versions.report.title'),
    `SN ${serialText(device.uid)}`,
    t('commander.versions.report.protocol', { version: `${device.protocol}.0` }),
    `Studio ${programs.studio}${programs.bridge === null ? '' : ` · Bridge ${programs.bridge}`}`,
    '',
    ...rows,
    ...(device.log
      ? ['', ...logEntries(device.log, t).map(({ label, value, day }) => `${label}: ${value}${day ? ` (${day})` : ''}`)]
      : []),
  ].join('\n');
};
