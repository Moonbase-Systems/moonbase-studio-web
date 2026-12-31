import type { TourProgressRecord } from '../models/tour.domain';

/** Where this browser keeps the progress. */
export interface TourProgressStorage {
  read(): TourProgressRecord;
  write(record: TourProgressRecord): void;
}

/**
 * The progress on the account of the user (TOUR-1). Studio has no login yet, so the only
 * implementation is empty. The real one replaces it in `createTourProgressSync`.
 */
export interface TourProgressSync {
  /**
   * The progress on the account, `null` when there is none or nobody is logged in. Nothing calls it
   * yet: how it joins the progress of the browser is decided together with the login.
   */
  pull(): Promise<TourProgressRecord | null>;
  push(record: TourProgressRecord): Promise<void>;
}
