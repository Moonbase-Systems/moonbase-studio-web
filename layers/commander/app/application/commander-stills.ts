import type { CommanderDevice } from '../models/commander-device.domain';
import type { CommanderProfile } from '../models/commander-profile.domain';

/** The deck asks for one a second when the profile does not say. */
export const STILL_EVERY_MS = 1000;
/** Choices for one key, in milliseconds. */
export const STILL_CHOICES_MS = [500, 1000, 2000, 5000, 10_000] as const;

/** Sources whose picture is on a key that can be seen now, with the shortest time between two pictures. */
export const wantedStills = (
  device: CommanderDevice | null,
  profile: CommanderProfile | null,
): ReadonlyMap<string, number> => {
  const wanted = new Map<string, number>();
  const decks = new Set(device?.modules.filter(({ type }) => type === 'deck').map(({ uid }) => uid));
  for (const { kind, control, page, sourceId, refreshMs } of profile?.faces ?? []) {
    const shown = device?.keyPages[control.moduleUid] ?? { page: 0, visible: true };
    if (kind !== 'camera' || !sourceId || !decks.has(control.moduleUid) || !shown.visible || shown.page !== page) {
      continue;
    }
    wanted.set(sourceId, Math.min(wanted.get(sourceId) ?? Infinity, refreshMs || STILL_EVERY_MS));
  }
  return wanted;
};

/** Sources whose time has come, the one that waits longest first. */
export const stillsDue = (
  wanted: ReadonlyMap<string, number>,
  askedAt: ReadonlyMap<string, number>,
  now: number,
): string[] => {
  const late = (id: string, every: number) => now - (askedAt.get(id) ?? -Infinity) - every;
  return [...wanted]
    .map(([id, every]) => ({ id, by: late(id, every) }))
    .filter(({ by }) => by >= 0)
    .sort((left, right) => right.by - left.by)
    .map(({ id }) => id);
};
