import type { CommanderVersionRow } from '../../application/commander-versions';

export const stateOf = ({ due }: CommanderVersionRow): 'due' | 'current' | 'unknown' =>
  due === null ? 'unknown' : due ? 'due' : 'current';

export const stateTone = ({ due }: CommanderVersionRow): string => (due ? 'text-warning' : 'text-on-surface-dim');
