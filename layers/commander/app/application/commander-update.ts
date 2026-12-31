import type { CommanderModule } from '../models/commander-device.domain';
import {
  type CommanderFirmware,
  type CommanderUpdateChoice,
  type CommanderUpdateStep,
  isOver,
} from '../models/commander-update.domain';

type Target = Pick<CommanderModule, 'uid' | 'type' | 'firmware' | 'bay'>;

/** Above zero: `left` is newer. */
export const compareVersions = (left: string, right: string): number => {
  const [a, b] = [left, right].map((text) => text.split('.').map(Number));
  return [0, 1, 2].map((part) => (a?.[part] ?? 0) - (b?.[part] ?? 0)).find((difference) => difference !== 0) ?? 0;
};

/** What the file means for each module. */
export const updateChoices = (
  modules: readonly Target[],
  firmwares: readonly CommanderFirmware[],
): CommanderUpdateChoice[] =>
  modules
    .filter(({ type }) => type !== 'unknown')
    .map(({ uid, type, firmware, bay }) => {
      const found = firmwares.find((image) => image.type === type);
      const order = found ? compareVersions(found.version, firmware) : 0;
      const relation = !found ? 'missing' : order > 0 ? 'newer' : order < 0 ? 'older' : 'same';
      return { uid, type, inBay: bay !== null, from: firmware, to: found?.version ?? null, relation };
    });

/** Bytes a second: over the cable, and over the bus into a deck in a bay. */
const CABLE_SPEED = 70_000;
const BAY_SPEED = 3000;
/** Seconds of the new program until it is confirmed. */
const TRIAL = 12;
/** Seconds to write one module on the bus. */
const MODULE = 20;

type Part = Pick<CommanderUpdateStep, 'type' | 'inBay'>;

/** How long a module takes after its image is on the device, in seconds. */
const weight = ({ type, inBay }: Part, bytes: number) =>
  type === 'deck' && inBay ? bytes / BAY_SPEED + TRIAL : type === 'core' || type === 'deck' ? TRIAL : MODULE;

const sizeOf = (type: Part['type'], firmwares: readonly CommanderFirmware[]) =>
  firmwares.find((image) => image.type === type)?.content.length ?? 0;

/** The bytes that go over the cable. Modules of one type share an image. */
const bytesOf = (parts: readonly Part[], firmwares: readonly CommanderFirmware[]) =>
  [...new Set(parts.map(({ type }) => type))].reduce((sum, type) => sum + sizeOf(type, firmwares), 0);

/** How long the whole update takes, about. */
export const updateSeconds = (parts: readonly Part[], firmwares: readonly CommanderFirmware[]): number =>
  Math.round(
    parts.reduce(
      (sum, part) => sum + weight(part, sizeOf(part.type, firmwares)),
      bytesOf(parts, firmwares) / CABLE_SPEED,
    ),
  );

/** The whole update as 0 to 1. `sent` counts the bytes of all images that have arrived. */
export const updateProgress = (
  steps: readonly CommanderUpdateStep[],
  firmwares: readonly CommanderFirmware[],
  sent: number,
): number => {
  const total = bytesOf(steps, firmwares);
  const parts = [
    { size: total / CABLE_SPEED, done: total > 0 ? Math.min(1, sent / total) : 1 },
    ...steps.map((step) => ({
      size: weight(step, sizeOf(step.type, firmwares)),
      // The restart is the last tenth.
      done: isOver(step) ? 1 : step.state === 'restarting' ? 0.9 : (step.percent / 100) * 0.9,
    })),
  ];
  const whole = parts.reduce((sum, { size }) => sum + size, 0);
  return whole > 0 ? parts.reduce((sum, { size, done }) => sum + size * done, 0) / whole : 0;
};

/** The module the host talks to goes last, because its restart ends the link. */
export const inOrder = <T extends { uid: string }>(items: readonly T[], directUid: string): T[] => [
  ...items.filter(({ uid }) => uid !== directUid),
  ...items.filter(({ uid }) => uid === directUid),
];
