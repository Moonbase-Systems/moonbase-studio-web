import type { ExternalTourStep, Tour, TourRun, TourStep, TourStepStatus } from '../models/tour.domain';

/** What the engine asks the registries about a step. */
export type TourFacts = {
  /** The first requirement that is not met, `null` when the step can be done. */
  unmet: (step: TourStep) => { reasonKey: string | null } | null;
  /** The condition of `waitFor` holds. `null` when nobody registered it: the step then asks for nothing. */
  fulfilled: (step: TourStep) => boolean | null;
};

const indexOfStep = (tour: Tour, stepId: string): number => tour.steps.findIndex((step) => step.id === stepId);

/** The nearest available step from `from` (included) in the direction. */
const availableFrom = (tour: Tour, from: number, direction: 1 | -1, facts: TourFacts): TourStep | null => {
  for (let index = from; index >= 0 && index < tour.steps.length; index += direction) {
    const step = tour.steps[index];
    if (step && !facts.unmet(step)) {
      return step;
    }
  }
  return null;
};

const enter = (tour: Tour, step: TourStep, facts: TourFacts): TourRun => {
  const fulfilled = step.waitFor === undefined ? null : facts.fulfilled(step);
  return {
    tourId: tour.id,
    stepId: step.id,
    phase: fulfilled === null ? 'info' : fulfilled ? 'done' : 'waiting',
  };
};

export const currentStep = (tour: Tour, run: TourRun): TourStep | null =>
  tour.steps.find((step) => step.id === run.stepId) ?? null;

/** Opens the tour on its first available step. `null` when there is none. */
export const startRun = (tour: Tour, facts: TourFacts): TourRun | null => {
  const step = availableFrom(tour, 0, 1, facts);
  return step ? enter(tour, step, facts) : null;
};

/**
 * Opens the tour on a remembered step. When that step is not available now, on the next one that
 * is, and past the end on the nearest one before. A step the tour no longer has starts it over.
 */
export const resumeRun = (tour: Tour, stepId: string, facts: TourFacts): TourRun | null => {
  const index = indexOfStep(tour, stepId);
  if (index < 0) {
    return startRun(tour, facts);
  }
  const step = availableFrom(tour, index, 1, facts) ?? availableFrom(tour, index, -1, facts);
  return step ? enter(tour, step, facts) : null;
};

/** The step after the current one, whatever its phase. `null`: the tour is over. */
export const forward = (tour: Tour, run: TourRun, facts: TourFacts): TourRun | null => {
  const step = availableFrom(tour, indexOfStep(tour, run.stepId) + 1, 1, facts);
  return step ? enter(tour, step, facts) : null;
};

/** The step before the current one. On the first one the run stays as it is. */
export const backward = (tour: Tour, run: TourRun, facts: TourFacts): TourRun => {
  const step = availableFrom(tour, indexOfStep(tour, run.stepId) - 1, -1, facts);
  return step ? enter(tour, step, facts) : run;
};

/** The action of the step was done. Undoing it later does not take the step back. */
export const fulfil = (run: TourRun): TourRun => (run.phase === 'waiting' ? { ...run, phase: 'just-done' } : run);

/**
 * Next works unless the step waits for its action. A step that lost its requirement meanwhile (Bridge
 * was closed) cannot be done any more, so it does not hold the user.
 */
export const canGoForward = (tour: Tour, run: TourRun, facts: TourFacts): boolean => {
  const step = currentStep(tour, run);
  return run.phase !== 'waiting' || step === null || facts.unmet(step) !== null;
};

export const isFirstStep = (tour: Tour, run: TourRun, facts: TourFacts): boolean =>
  availableFrom(tour, indexOfStep(tour, run.stepId) - 1, -1, facts) === null;

export const isLastStep = (tour: Tour, run: TourRun, facts: TourFacts): boolean =>
  availableFrom(tour, indexOfStep(tour, run.stepId) + 1, 1, facts) === null;

/** Every step of the tour with its state, for the list with the greyed ones. */
export const stepStatuses = (tour: Tour, currentStepId: string | null, facts: TourFacts): TourStepStatus[] =>
  tour.steps.map((step, index) => {
    const unmet = facts.unmet(step);
    return {
      step,
      position: index + 1,
      current: step.id === currentStepId,
      available: unmet === null,
      reasonKey: unmet?.reasonKey ?? null,
    };
  });

/** The device repeats its state after every connection. The same step must not count as a change. */
export const sameExternalStep = (one: ExternalTourStep | null, other: ExternalTourStep | null): boolean =>
  one === other ||
  (one !== null &&
    other !== null &&
    one.stepId === other.stepId &&
    one.index === other.index &&
    one.total === other.total &&
    one.label === other.label);
