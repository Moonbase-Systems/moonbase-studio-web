import type { TourProgressSync } from '../ports/tour-progress-port';

/** Does nothing until Studio has a login and the server a field for the progress (TOUR-1). */
export const createTourProgressSync = (): TourProgressSync => ({
  pull: () => Promise.resolve(null),
  push: () => Promise.resolve(),
});
