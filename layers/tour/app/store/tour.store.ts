import { defineStore } from 'pinia';
import { computed, shallowRef, watch } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import {
  backward,
  canGoForward,
  currentStep,
  forward,
  fulfil,
  isFirstStep,
  isLastStep,
  resumeRun,
  sameExternalStep,
  startRun,
  stepStatuses,
  type TourFacts,
} from '../application/tour-engine';
import { createTourRegistry } from '../application/tour-registry';
import type {
  ExternalTourStep,
  Tour,
  TourBroadcast,
  TourMode,
  TourRun,
  TourStartRefusal,
  TourStartResult,
  TourStep,
  TourStepStatus,
} from '../models/tour.domain';
import { useTourProgressStore } from './tour-progress.store';

/** How long "Done" stays before the tour goes on by itself. */
export const DONE_PAUSE_MS = 1200;

/** Whether a step can be done now. `isMet` is read in a computed, so it must read reactive state. */
export type TourRequirement = {
  isMet: () => boolean;
  /** Text shown while it is not met. */
  reasonKey: string;
};

/** Whether the action of a step is done. Read in a computed, like `TourRequirement.isMet`. */
export type TourCondition = () => boolean;

/**
 * Brings the anchor of a step on screen. It changes only the view: never the document, never anything in
 * Bridge. It runs each time the step opens, so it must change nothing when the view is already right.
 */
export type TourPreparation = () => void;

/**
 * The tours: which one runs, on which step, and in which mode.
 *
 * The layer knows no other layer and no tour. They register their tours and steps, what the steps need
 * (`registerRequirement`, `registerCondition`, `registerPreparation`), and what is on air
 * (`registerBroadcast`).
 * Two modes exclude each other: a tour of Studio (`start`, `next`, `back`), and a step that another
 * device shows (`show`, `stop`), which wins and puts the tour of Studio aside.
 */
export const useTourStore = defineStore(STORE_KEYS.TOUR, () => {
  const progress = useTourProgressStore();

  const requirements = createTourRegistry<TourRequirement>();
  const conditions = createTourRegistry<TourCondition>();
  const preparations = createTourRegistry<TourPreparation>();
  const tours = createTourRegistry<Tour>();
  const offers = createTourRegistry<{ tourId: string }>();
  const externalSteps = createTourRegistry<TourStep>();
  const broadcasts = createTourRegistry<() => TourBroadcast>();

  const run = shallowRef<TourRun | null>(null);
  const external = shallowRef<ExternalTourStep | null>(null);

  const facts: TourFacts = {
    unmet(step) {
      for (const name of step.requires ?? []) {
        const requirement = requirements.get(name);
        if (!requirement?.isMet()) {
          return { reasonKey: requirement?.reasonKey ?? null };
        }
      }
      return null;
    },
    fulfilled: (step) => (step.waitFor === undefined ? null : (conditions.get(step.waitFor)?.() ?? null)),
  };

  const onAir = computed<TourBroadcast>(() => broadcasts.get('studio')?.() ?? { streaming: false, recording: false });
  /** Tours do not start now (TOUR-3). */
  const blocked = computed(() => onAir.value.streaming || onAir.value.recording);

  const mode = computed<TourMode>(() => (external.value ? 'external' : run.value ? 'internal' : 'none'));

  /** The tour of Studio, also while an external step covers it. */
  const tour = computed(() => (run.value ? (tours.get(run.value.tourId) ?? null) : null));

  /** The step on screen. `null` in the external mode for a step no layer registered: the card has only its label. */
  const step = computed<TourStep | null>(() => {
    if (external.value) {
      return externalSteps.get(external.value.stepId) ?? null;
    }
    return tour.value && run.value ? currentStep(tour.value, run.value) : null;
  });

  /** Place for "Step n of N". Steps that are not available count too, so the numbers match the list. */
  const position = computed(() => {
    if (external.value) {
      return { n: external.value.index, total: external.value.total };
    }
    const current = tour.value;
    return current && step.value ? { n: current.steps.indexOf(step.value) + 1, total: current.steps.length } : null;
  });

  /** What the card of a tour of Studio shows. `null` in the other modes. */
  const card = computed(() => {
    const current = tour.value;
    if (mode.value !== 'internal' || !current || !run.value) {
      return null;
    }
    return {
      phase: run.value.phase,
      canNext: canGoForward(current, run.value, facts),
      canBack: !isFirstStep(current, run.value, facts),
      last: isLastStep(current, run.value, facts),
    };
  });

  /** The tour to propose on the first entry. `null` until its layer registers it. */
  const offeredTourId = computed(() => {
    const tourId = offers.get('first')?.tourId;
    return tourId !== undefined && tours.get(tourId) ? tourId : null;
  });
  /** The proposal may be shown. */
  const offered = computed(
    () =>
      offeredTourId.value !== null && progress.mayOffer(offeredTourId.value) && !blocked.value && mode.value === 'none',
  );

  let doneTimer: ReturnType<typeof setTimeout> | null = null;

  function setRun(next: TourRun | null): void {
    if (doneTimer !== null) {
      clearTimeout(doneTimer);
      doneTimer = null;
    }
    run.value = next;
    if (next) {
      progress.saveStep(next.tourId, next.stepId);
    }
  }

  function prepareStep(): void {
    const name = step.value?.prepare;
    if (name !== undefined) {
      preparations.get(name)?.();
    }
  }

  /** Opens a step, also one the tour comes back to. */
  function enter(next: TourRun): void {
    setRun(next);
    prepareStep();
  }

  function refusal(target: Tour | undefined): TourStartRefusal | null {
    if (external.value) {
      return 'external';
    }
    if (blocked.value) {
      return 'on-air';
    }
    if (!target) {
      return 'unknown-tour';
    }
    // The demo project comes from the Commander layer. Open it here before the first step, close it
    // in `leave` and `finish`, and take this refusal out.
    return target.project === 'demo' ? 'no-demo-project' : null;
  }

  function open(tourId: string, find: (target: Tour) => TourRun | null): TourStartResult {
    const target = tours.get(tourId);
    const reason = refusal(target);
    if (reason || !target) {
      return { ok: false, reason: reason ?? 'unknown-tour' };
    }
    const next = find(target);
    if (!next) {
      return { ok: false, reason: 'no-step' };
    }
    enter(next);
    return { ok: true };
  }

  /** Runs a tour of Studio from its first step. */
  const start = (tourId: string): TourStartResult => open(tourId, (target) => startRun(target, facts));

  /** Runs a tour of Studio from the step it was left on. */
  const resume = (tourId: string): TourStartResult =>
    open(tourId, (target) => {
      const { stepId } = progress.of(tourId);
      return stepId === null ? startRun(target, facts) : resumeRun(target, stepId, facts);
    });

  /** Ends the tour as completed. */
  function finish(): void {
    if (mode.value !== 'internal' || !run.value) {
      return;
    }
    const { tourId } = run.value;
    setRun(null);
    progress.complete(tourId);
  }

  /** Goes on whatever the step waits for. After the last step the tour is completed. */
  function skipStep(): void {
    if (mode.value !== 'internal' || !tour.value || !run.value) {
      return;
    }
    const next = forward(tour.value, run.value, facts);
    if (next) {
      enter(next);
    } else {
      finish();
    }
  }

  /** Next. Does nothing while the step waits for its action. */
  function next(): void {
    if (card.value?.canNext) {
      skipStep();
    }
  }

  function back(): void {
    if (mode.value === 'internal' && tour.value && run.value && card.value?.canBack) {
      enter(backward(tour.value, run.value, facts));
    }
  }

  /** Breaks the tour off. It stays in progress on this step, for `resume`. */
  function leave(): void {
    if (mode.value === 'internal') {
      setRun(null);
    }
  }

  /** Shows a step of a tour that runs on another device. Showing the same step again changes nothing. */
  function show(next: ExternalTourStep): void {
    if (sameExternalStep(external.value, next)) {
      return;
    }
    if (run.value && !external.value) {
      // Stops the pause after "Done": the tour must not go on under the external step.
      setRun(run.value);
    }
    external.value = { stepId: next.stepId, index: next.index, total: next.total, label: next.label };
    prepareStep();
  }

  /** The tour of the other device ended. A tour of Studio that was put aside comes back on its step. */
  function stop(): void {
    if (!external.value) {
      return;
    }
    external.value = null;
    if (!run.value) {
      return;
    }
    const back = tour.value ? resumeRun(tour.value, run.value.stepId, facts) : null;
    if (back) {
      enter(back);
    } else {
      setRun(null);
    }
  }

  watch(
    () => {
      const current = mode.value === 'internal' && run.value?.phase === 'waiting' ? step.value : null;
      return current !== null && facts.fulfilled(current) === true;
    },
    (done) => {
      if (!done || !run.value) {
        return;
      }
      setRun(fulfil(run.value));
      doneTimer = setTimeout(next, DONE_PAUSE_MS);
    },
  );

  // Only a stream ends a tour. An external step stays: its device decides about its own tour.
  watch(
    () => onAir.value.streaming,
    (streaming) => {
      if (streaming && run.value) {
        setRun(null);
      }
    },
  );

  /** Steps of a tour with their state now, for the list with the greyed ones. */
  function stepsOf(tourId: string): TourStepStatus[] {
    const target = tours.get(tourId);
    const stepId = run.value?.tourId === tourId ? run.value.stepId : progress.of(tourId).stepId;
    return target ? stepStatuses(target, stepId, facts) : [];
  }

  return {
    mode,
    tour,
    step,
    position,
    card,
    external,
    blocked,
    offered,
    offeredTourId,
    stepsOf,
    start,
    resume,
    next,
    back,
    skipStep,
    leave,
    finish,
    show,
    stop,
    registerTour: (value: Tour) => tours.register(value.id, value),
    /** Names the one tour Studio proposes on the first entry. The others wait in the Help menu. */
    registerOffer: (tourId: string) => offers.register('first', { tourId }),
    /** Texts and anchors of the steps `show` names. */
    registerExternalStep: (value: TourStep) => externalSteps.register(value.id, value),
    registerRequirement: requirements.register,
    registerCondition: conditions.register,
    registerPreparation: preparations.register,
    /** Says whether Studio streams or records. The one who knows is the studio layer. */
    registerBroadcast: (read: () => TourBroadcast) => broadcasts.register('studio', read),
  };
});
