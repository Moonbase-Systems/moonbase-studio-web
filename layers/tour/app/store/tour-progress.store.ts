import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import {
  emptyTourProgress,
  progressOf,
  progressStatus,
  shouldOfferTour,
  withCompleted,
  withStep,
} from '../application/tour-progress';
import { createTourProgressSync } from '../infrastructure/account-tour-progress';
import { createBrowserTourProgress } from '../infrastructure/browser-tour-progress';
import type { TourProgress, TourProgressRecord, TourProgressStatus } from '../models/tour.domain';

/** How far the user got in each tour, and whether Studio may propose one. */
export const useTourProgressStore = defineStore(STORE_KEYS.TOUR_PROGRESS, () => {
  const storage = createBrowserTourProgress();
  const account = createTourProgressSync();

  /** Not returned, so no server state can hydrate over what this browser holds. */
  const record = shallowRef<TourProgressRecord>(import.meta.server ? emptyTourProgress() : storage.read());
  /** The proposal was closed on this visit. */
  const offerDismissed = ref(false);
  /** The user has just turned the hints off on the proposal and has not answered the information yet. */
  const hintsOffNotice = ref(false);

  watch(record, (value) => {
    storage.write(value);
    void account.push(value);
  });

  const hintsOff = computed(() => record.value.hintsOff);
  /** Studio may propose this tour, as far as the user is concerned. */
  const mayOffer = (tourId: string): boolean => shouldOfferTour(record.value, tourId, offerDismissed.value);

  const of = (tourId: string): TourProgress => progressOf(record.value, tourId);
  const statusOf = (tourId: string): TourProgressStatus => progressStatus(of(tourId));

  function saveStep(tourId: string, stepId: string): void {
    if (of(tourId).stepId !== stepId) {
      record.value = withStep(record.value, tourId, stepId);
    }
  }

  function complete(tourId: string): void {
    record.value = withCompleted(record.value, tourId);
  }

  /** The switch in the Help menu. It says by itself how it stands, so no information follows. */
  function setHintsOff(value: boolean): void {
    hintsOffNotice.value = false;
    record.value = { ...record.value, hintsOff: value };
  }

  /** "Turn off hints" on the proposal. The information with "Undo" and "OK" takes its place. */
  function turnHintsOff(): void {
    setHintsOff(true);
    hintsOffNotice.value = true;
  }

  /** "Undo": the hints are on again, and the proposal comes back. */
  function undoHintsOff(): void {
    setHintsOff(false);
  }

  /** "OK". */
  function closeHintsOffNotice(): void {
    hintsOffNotice.value = false;
  }

  /** "Skip" on the proposal. */
  function skipOffer(): void {
    offerDismissed.value = true;
    record.value = { ...record.value, offerSkipped: true };
  }

  return {
    hintsOff,
    hintsOffNotice: computed(() => hintsOffNotice.value),
    mayOffer,
    of,
    statusOf,
    saveStep,
    complete,
    setHintsOff,
    turnHintsOff,
    undoHintsOff,
    closeHintsOffNotice,
    skipOffer,
  };
});
