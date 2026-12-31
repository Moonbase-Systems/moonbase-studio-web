import { describe, expect, it } from 'vitest';

import {
  emptyTourProgress,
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
    expect(progressStatus(progressOf(empty, 'first'))).toBe('not-started');
    const started = withStep(empty, 'first', 'step-2');
    expect(progressStatus(progressOf(started, 'first'))).toBe('in-progress');
    expect(progressStatus(progressOf(withCompleted(started, 'first'), 'first'))).toBe('completed');
  });

  it('remembers that a tour started again was completed', () => {
    const again = withStep(withCompleted(empty, 'first'), 'first', 'step-1');
    expect(progressOf(again, 'first')).toEqual({ stepId: 'step-1', completed: true });
    expect(progressStatus(progressOf(again, 'first'))).toBe('in-progress');
    expect(shouldOfferTour(again, 'first', false)).toBe(false);
  });

  it('writes and reads the same record', () => {
    const record = { ...withStep(withCompleted(empty, 'second'), 'first', 'step-2'), hintsOff: true };
    expect(parseTourProgress(serializeTourProgress(record))).toEqual(record);
  });

  it('reads a broken or foreign record as far as it makes sense', () => {
    for (const stored of [null, '', '{', '[]', '7', 'null']) {
      expect(parseTourProgress(stored)).toEqual(empty);
    }
    expect(parseTourProgress('{"tours":{"first":{"stepId":4},"second":null},"hintsOff":"yes"}')).toEqual({
      ...empty,
      tours: { first: { stepId: null, completed: false } },
    });
  });

  it('does not take a name from the prototype for a tour', () => {
    expect(progressOf(empty, 'constructor')).toEqual({ stepId: null, completed: false });
  });

  describe('proposal', () => {
    it('comes on the first entry, and until the tour is completed', () => {
      expect(shouldOfferTour(empty, 'first', false)).toBe(true);
      expect(shouldOfferTour(withStep(empty, 'first', 'step-2'), 'first', false)).toBe(true);
      expect(shouldOfferTour(withCompleted(empty, 'first'), 'first', false)).toBe(false);
    });

    it('looks only at the proposed tour', () => {
      expect(shouldOfferTour(withCompleted(empty, 'second'), 'first', false)).toBe(true);
    });

    it('does not come with the hints off', () => {
      expect(shouldOfferTour({ ...empty, hintsOff: true }, 'first', false)).toBe(false);
    });

    it('comes back after Skip only when the flag says so, and never on the same visit', () => {
      const skipped = { ...empty, offerSkipped: true };
      expect(shouldOfferTour(skipped, 'first', false)).toBe(false);
      expect(shouldOfferTour(skipped, 'first', false, false)).toBe(true);
      expect(shouldOfferTour(skipped, 'first', true, false)).toBe(false);
    });
  });
});
