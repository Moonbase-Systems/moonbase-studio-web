import type { CommanderTourTrace, CommanderTourTraces } from '../application/commander-tour-profile';

const keyOf = (device: string) => `moonbase.commander.tour-profile.${device}`;

const isTrace = (value: unknown): value is CommanderTourTrace => {
  const trace = value as Partial<CommanderTourTrace> | null;
  return (
    typeof trace?.device === 'string' &&
    typeof trace.id === 'number' &&
    typeof trace.name === 'string' &&
    typeof trace.previous === 'number'
  );
};

/** In this browser. A private window forgets it with the tab, and the profile stays on the device until it is deleted by hand. */
export const browserTourTraces: CommanderTourTraces = {
  read: (device) => {
    try {
      const trace: unknown = JSON.parse(localStorage.getItem(keyOf(device)) ?? 'null');
      return isTrace(trace) ? trace : null;
    } catch {
      return null;
    }
  },
  write: (trace) => {
    try {
      localStorage.setItem(keyOf(trace.device), JSON.stringify(trace));
    } catch {
      // Without the storage the tour still cleans up after itself while the tab is open.
    }
  },
  remove: (device) => {
    try {
      localStorage.removeItem(keyOf(device));
    } catch {
      // Nothing was kept.
    }
  },
};
