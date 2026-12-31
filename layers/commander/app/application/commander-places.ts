import type { CommanderModule } from '../models/commander-device.domain';

type Placed = {
  uid: string;
  edge: 'left' | 'right' | null;
  position: number;
  bay: { uid: string; slot: number } | null;
};

/** The modules as they stand on the desk: the left side from the outside in, `core`, the right side. */
export const placesOf = <T extends Placed>(modules: readonly T[]): { module: T; inside: T[] }[] => {
  const side = ({ edge, position }: T) => (edge === 'left' ? -position : edge === 'right' ? position : 0);
  return modules
    .filter(({ bay }) => bay === null)
    .sort((left, right) => side(left) - side(right))
    .map((module) => ({
      module,
      inside: modules
        .filter(({ bay }) => bay?.uid === module.uid)
        .sort((left, right) => (left.bay?.slot ?? 0) - (right.bay?.slot ?? 0)),
    }));
};

/** What to say at a module that does not simply work: its fault, else its state. A Bay reports the fuse of its slots itself. */
export const warningOf = ({ state, fault }: Pick<CommanderModule, 'state' | 'fault'>): string | null => {
  if (fault) {
    return `commander.fault.${fault}`;
  }
  return state === 'ready' ? null : `commander.moduleState.${state}`;
};
