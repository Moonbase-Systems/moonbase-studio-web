import type { TourProgress, TourProgressRecord, TourProgressStatus } from '../models/tour.domain';

export const TOUR_PROGRESS_STORAGE_KEY = 'moonbase.tour.progress.v1';

/** The tour Studio proposes on the first entry to the editor. The others wait in the Help menu. */
export const OFFERED_TOUR_ID = 'basics';

/**
 * A skipped proposal does not come back by itself. With `false` it comes back on the next visit.
 * Working assumption of TOUR-2: this flag is the only place to change it.
 */
export const SKIPPED_OFFER_IS_FINAL = true;

export const emptyTourProgress = (): TourProgressRecord => ({ tours: {}, hintsOff: false, offerSkipped: false });

const NOT_STARTED: TourProgress = { stepId: null, completed: false };

export const progressOf = (record: TourProgressRecord, tourId: string): TourProgress =>
  Object.hasOwn(record.tours, tourId) ? (record.tours[tourId] ?? NOT_STARTED) : NOT_STARTED;

/** A finished tour that was started again is in progress until it ends or is finished once more. */
export const progressStatus = ({ stepId, completed }: TourProgress): TourProgressStatus =>
  stepId !== null ? 'in-progress' : completed ? 'completed' : 'not-started';

const withTour = (record: TourProgressRecord, tourId: string, progress: TourProgress): TourProgressRecord => ({
  ...record,
  tours: { ...record.tours, [tourId]: progress },
});

export const withStep = (record: TourProgressRecord, tourId: string, stepId: string): TourProgressRecord =>
  withTour(record, tourId, { stepId, completed: progressOf(record, tourId).completed });

export const withCompleted = (record: TourProgressRecord, tourId: string): TourProgressRecord =>
  withTour(record, tourId, { stepId: null, completed: true });

/** Whether Studio may propose the first tour. `dismissed`: the proposal was closed on this visit. */
export const shouldOfferTour = (
  record: TourProgressRecord,
  dismissed: boolean,
  skippedIsFinal: boolean = SKIPPED_OFFER_IS_FINAL,
): boolean =>
  !progressOf(record, OFFERED_TOUR_ID).completed &&
  !record.hintsOff &&
  !dismissed &&
  !(skippedIsFinal && record.offerSkipped);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What the browser holds. Anything unknown is skipped, nothing throws. */
export const parseTourProgress = (stored: string | null): TourProgressRecord => {
  let raw: unknown;
  try {
    raw = JSON.parse(stored ?? 'null');
  } catch {
    return emptyTourProgress();
  }
  if (!isRecord(raw)) {
    return emptyTourProgress();
  }
  const tours = Object.entries(isRecord(raw.tours) ? raw.tours : {}).flatMap(([tourId, value]) =>
    isRecord(value)
      ? [
          [
            tourId,
            { stepId: typeof value.stepId === 'string' ? value.stepId : null, completed: value.completed === true },
          ] as const,
        ]
      : [],
  );
  return {
    tours: Object.fromEntries(tours),
    hintsOff: raw.hintsOff === true,
    offerSkipped: raw.offerSkipped === true,
  };
};

export const serializeTourProgress = (record: TourProgressRecord): string => JSON.stringify(record);
