import {
  emptyTourProgress,
  parseTourProgress,
  serializeTourProgress,
  TOUR_PROGRESS_STORAGE_KEY,
} from '../application/tour-progress';
import type { TourProgressStorage } from '../ports/tour-progress-port';

export const createBrowserTourProgress = (): TourProgressStorage => ({
  read() {
    if (typeof localStorage === 'undefined') {
      return emptyTourProgress();
    }
    try {
      return parseTourProgress(localStorage.getItem(TOUR_PROGRESS_STORAGE_KEY));
    } catch {
      // A private window keeps the progress only for this page.
      return emptyTourProgress();
    }
  },
  write(record) {
    try {
      localStorage.setItem(TOUR_PROGRESS_STORAGE_KEY, serializeTourProgress(record));
    } catch {
      // A private window keeps the progress only for this page.
    }
  },
});
