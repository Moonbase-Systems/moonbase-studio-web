import { describe, expect, it } from 'vitest';

import {
  emptyTourProgress,
  OFFERED_TOUR_ID,
  parseTourProgress,
  progressOf,
  progressStatus,
  serializeTourProgress,
  shouldOfferTour,
  withCompleted,
  withStep,
} from './tour-progress';

const empty = emptyTourProgress();

describe('tour progress', () => {
  it('goes from not started through a step to completed', () => {
    expect(progressStatus(progressOf(empty, 'basics'))).toBe('not-started');
    const started = withStep(empty, 'basics', 'preview');
    expect(progressStatus(progressOf(started, 'basics'))).toBe('in-progress');
    expect(progressStatus(progressOf(withCompleted(started, 'basics'), 'basics'))).toBe('completed');
  });

  it('remembers that a tour started again was completed', () => {
    const again = withStep(withCompleted(empty, 'basics'), 'basics', 'intro');
    expect(progressOf(again, 'basics')).toEqual({ stepId: 'intro', completed: true });
    expect(progressStatus(progressOf(again, 'basics'))).toBe('in-progress');
    expect(shouldOfferTour(again, false)).toBe(false);
  });

  it('writes and reads the same record', () => {
    const record = { ...withStep(withCompleted(empty, 'audio'), 'basics', 'preview'), hintsOff: true };
    expect(parseTourProgress(serializeTourProgress(record))).toEqual(record);
  });

  it('reads a broken or foreign record as far as it makes sense', () => {
    for (const stored of [null, '', '{', '[]', '7', 'null']) {
      expect(parseTourProgress(stored)).toEqual(empty);
    }
    expect(parseTourProgress('{"tours":{"basics":{"stepId":4},"audio":null},"hintsOff":"yes"}')).toEqual({
      ...empty,
      tours: { basics: { stepId: null, completed: false } },
    });
  });

  it('does not take a name from the prototype for a tour', () => {
    expect(progressOf(empty, 'constructor')).toEqual({ stepId: null, completed: false });
  });

  describe('proposal', () => {
    it('comes on the first entry, and until the tour is completed', () => {
      expect(shouldOfferTour(empty, false)).toBe(true);
      expect(shouldOfferTour(withStep(empty, OFFERED_TOUR_ID, 'preview'), false)).toBe(true);
      expect(shouldOfferTour(withCompleted(empty, OFFERED_TOUR_ID), false)).toBe(false);
    });

    it('looks only at the proposed tour', () => {
      expect(shouldOfferTour(withCompleted(empty, 'audio'), false)).toBe(true);
    });

    it('does not come with the hints off', () => {
      expect(shouldOfferTour({ ...empty, hintsOff: true }, false)).toBe(false);
    });

    it('comes back after Skip only when the flag says so, and never on the same visit', () => {
      const skipped = { ...empty, offerSkipped: true };
      expect(shouldOfferTour(skipped, false)).toBe(false);
      expect(shouldOfferTour(skipped, false, false)).toBe(true);
      expect(shouldOfferTour(skipped, true, false)).toBe(false);
    });
  });
});
