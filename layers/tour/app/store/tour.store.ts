import { defineStore } from 'pinia';
import { type Component, computed, shallowRef, watch } from 'vue';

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
  settle,
  startRun,
  stepStatuses,
  type TourFacts,
  tourNow,
  withoutOmitted,
} from '../application/tour-engine';
import { createTourRegistry } from '../application/tour-registry';
import type {
  ExternalTourEnd,
  ExternalTourStep,
  Tour,
  TourBroadcast,
  TourDevice,
  TourMode,
  TourProposal,
  TourRun,
  TourShowResult,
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
 * It may return the way back, for something that covers the page, such as an open menu. That runs when the
 * step closes.
 */
export type TourPreparation = () => (() => void) | undefined;

/**
 * Controls of another layer in the card of a step, for what the user cannot reach outside it while the tour runs.
 *
 * Only plain controls: buttons, a slider, a checkbox. Nothing that opens outside the card, such as a list, a menu or
 * a dialog: the page around the card takes no clicks, and the focus stays in the card.
 */
export type TourWidget = {
  /** Gets no props and gives no events. It is mounted when the step opens, and unmounted when it closes. */
  component: Component;
  /** `false`: the card has no place for it now. Read in a computed, like `TourRequirement.isMet`. */
  isShown: () => boolean;
};

/** The demo project of the tours with `project: 'demo'`. `isOpen` and `isTaken` are read in computeds. */
export type TourDemoProject = {
  /** Opens it over the project of the user. `false`: it did not open, and the project of the user stays. */
  open: () => Promise<boolean>;
  /** Gives the project of the user back, or calls the opening off. Never closes a project of something else. */
  close: () => void;
  /** The one `open` opened is on screen. */
  isOpen: () => boolean;
  /** Something else has a project of its own open, or is opening it. No tour takes its place. */
  isTaken: () => boolean;
};

/**
 * The tours: which one runs, on which step, and in which mode.
 *
 * The layer knows no other layer and no tour. They register their tours and steps, what the steps need
 * (`registerRequirement`, `registerCondition`, `registerPreparation`, `registerWidget`), how the demo project
 * opens (`registerDemoProject`), and what is on air (`registerBroadcast`).
 * Two modes exclude each other: a tour of Studio (`start`, `next`, `back`), and a step that another
 * device shows (`show`, `stop`), which wins and puts the tour of Studio aside.
 * A stream or a recording ends both. The layer of the other device hears about it (`registerExternalEnd`).
 */
export const useTourStore = defineStore(STORE_KEYS.TOUR, () => {
  const progress = useTourProgressStore();

  const requirements = createTourRegistry<TourRequirement>();
  const conditions = createTourRegistry<TourCondition>();
  const preparations = createTourRegistry<TourPreparation>();
  const widgets = createTourRegistry<TourWidget>();
  const tours = createTourRegistry<Tour>();
  const offers = createTourRegistry<{ tourId: string }>();
  const externalSteps = createTourRegistry<TourStep>();
  const broadcasts = createTourRegistry<() => TourBroadcast>();
  const devices = createTourRegistry<() => TourDevice>();
  const demoProjects = createTourRegistry<TourDemoProject>();
  const externalEnds = createTourRegistry<(reason: ExternalTourEnd) => void>();

  const run = shallowRef<TourRun | null>(null);
  const external = shallowRef<ExternalTourStep | null>(null);
  /** The start that waits for the demo project to open. Another object, or `null`: nobody wants that one any more. */
  let opening: object | null = null;
  /** The tour whose demo project did not open. */
  const demoFailed = shallowRef<string | null>(null);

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
  /** No tour runs now, of Studio or of another device (TOUR-3). */
  const blocked = computed(() => onAir.value.streaming || onAir.value.recording);

  const mode = computed<TourMode>(() => (external.value ? 'external' : run.value ? 'internal' : 'none'));

  const device = computed<TourDevice>(() => devices.get('device')?.() ?? { touring: false, rehearsal: false });
  /**
   * No real stream or recording starts from this tab: a tour runs, here or on the other device. Never while a
   * real one runs, whatever the device says: nothing may hold back its stop.
   */
  const outputHeld = computed(() => !blocked.value && (mode.value !== 'none' || device.value.touring));

  /** The tour of Studio, also while an external step covers it. */
  const tour = computed<Tour | null>(() => {
    const target = run.value ? tours.get(run.value.tourId) : undefined;
    return target && run.value ? withoutOmitted(target, run.value.omitted) : null;
  });

  /**
   * Start and stop of the output are a rehearsal now: the tour of Studio on screen teaches them, or the step of
   * the other device does. A tour of Studio put aside under an external step does not count. True only while
   * `outputHeld` is.
   */
  const rehearsal = computed(() => {
    const here = mode.value === 'internal' && tour.value?.rehearsal === true;
    return outputHeld.value && (here || (device.value.touring && device.value.rehearsal));
  });

  /** The step on screen. `null` in the external mode for a step no layer registered: the card has only its label. */
  const step = computed<TourStep | null>(() => {
    if (external.value) {
      return externalSteps.get(external.value.stepId) ?? null;
    }
    return tour.value && run.value ? currentStep(tour.value, run.value) : null;
  });

  /** Text of the step now. It changes with the requirement of `bodyWhen`. */
  const bodyKey = computed(() => {
    const other = step.value?.bodyWhen;
    return (other && requirements.get(other.requires)?.isMet() ? other.bodyKey : step.value?.bodyKey) ?? null;
  });

  /** The controls in the card of the step now. */
  const widget = computed<Component | null>(() => {
    const entry = step.value?.widget === undefined ? undefined : widgets.get(step.value.widget);
    return entry?.isShown() ? entry.component : null;
  });

  const demoProject = computed(() => demoProjects.get('demo') ?? null);
  /** A tour on the demo project cannot start now: something else has a project of its own open. */
  const demoTaken = computed(() => demoProject.value?.isTaken() ?? false);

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
  /**
   * The tour to propose waits for the user: they have not finished it, skipped it, or turned the hints
   * off. Another proposal in the same place waits until this is over (TOUR-10), also while the tour runs.
   */
  const proposalPending = computed(
    () => offeredTourId.value !== null && (progress.hintsOffNotice || progress.mayOffer(offeredTourId.value)),
  );
  /** What to show in the place of the proposal now. */
  const proposal = computed<TourProposal | null>(() => {
    if (!proposalPending.value || mode.value !== 'none') {
      return null;
    }
    if (progress.hintsOffNotice) {
      return 'hints-off';
    }
    return blocked.value ? null : 'tour';
  });

  /** The tours of the Help menu, in the order they were registered. */
  const available = computed(() => tours.all());

  let doneTimer: ReturnType<typeof setTimeout> | null = null;

  function setRun(next: TourRun | null): void {
    if (doneTimer !== null) {
      clearTimeout(doneTimer);
      doneTimer = null;
    }
    run.value = next;
    if (next) {
      const target = tours.get(next.tourId);
      progress.saveStep(next.tourId, target?.steps.find(({ id }) => id === next.stepId)?.resumeAt ?? next.stepId);
    }
  }

  let tidy: (() => void) | null = null;

  /** Takes back what the preparation of the step that closes left open. */
  function tidyStep(): void {
    const undo = tidy;
    tidy = null;
    undo?.();
  }

  function prepareStep(): void {
    const name = step.value?.prepare;
    tidy = (name === undefined ? undefined : preparations.get(name)?.()) ?? null;
  }

  /** Opens a step, also one the tour comes back to. */
  function enter(next: TourRun): void {
    tidyStep();
    setRun(next);
    prepareStep();
    if (tour.value && run.value) {
      run.value = settle(tour.value, run.value, facts);
    }
  }

  /** A tour runs on the demo project, or waits for it. */
  const onDemo = (): boolean => opening !== null || tour.value?.project === 'demo';

  /** Takes the tour off the screen, and the demo project with it. Its progress stays. */
  function close(): void {
    const withDemo = onDemo();
    tidyStep();
    setRun(null);
    opening = null;
    if (withDemo) {
      demoProject.value?.close();
    }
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
    if (target.project !== 'demo') {
      return null;
    }
    if (!demoProject.value) {
      return 'no-demo-project';
    }
    return demoTaken.value ? 'demo-project-taken' : null;
  }

  function begin(next: TourRun): void {
    progress.closeHintsOffNotice();
    enter(next);
  }

  /** The step is looked for when the project is open: what the steps ask about depends on it. */
  async function openOnDemo(
    target: Tour,
    demo: TourDemoProject,
    find: (target: Tour) => TourRun | null,
  ): Promise<void> {
    const mine = {};
    opening = mine;
    const opened = await demo.open();
    const wanted = opening === mine && demoProject.value === demo;
    if (opening === mine) {
      opening = null;
    }
    if (!opened) {
      if (wanted) {
        demoFailed.value = target.id;
      }
      return;
    }
    const next = wanted ? find(target) : null;
    if (next) {
      begin(next);
    } else {
      demo.close();
    }
  }

  function open(tourId: string, find: (target: Tour) => TourRun | null): TourStartResult {
    const target = tours.get(tourId);
    demoFailed.value = null;
    const reason = refusal(target);
    if (reason || !target) {
      return { ok: false, reason: reason ?? 'unknown-tour' };
    }
    if (target.project === 'demo' && demoProject.value) {
      close();
      void openOnDemo(target, demoProject.value, find);
      return { ok: true };
    }
    if (onDemo()) {
      close();
    }
    const next = find(target);
    if (!next) {
      return { ok: false, reason: 'no-step' };
    }
    begin(next);
    return { ok: true };
  }

  /** Runs a tour of Studio from its first step. One on the demo project starts when that is open. */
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
    close();
    progress.complete(tourId);
  }

  /** Next. Does nothing while the step waits for its action. After the last step the tour is completed. */
  function next(): void {
    if (!card.value?.canNext || !tour.value || !run.value) {
      return;
    }
    const following = forward(tour.value, run.value, facts);
    if (following) {
      enter(following);
    } else {
      finish();
    }
  }

  function back(): void {
    if (mode.value === 'internal' && tour.value && run.value && card.value?.canBack) {
      enter(backward(tour.value, run.value, facts));
    }
  }

  /**
   * "Skip the tour": breaks the tour off. It stays in progress on this step, for `resume`. The tour that
   * was proposed is skipped with it, so the proposal does not come back at once.
   *
   * On a step of another device it ends the tour of that device: a tour of Studio put aside comes back, as
   * after `stop`, and then the layer of the device hears `skipped`.
   */
  function leave(): void {
    if (external.value) {
      stop();
      externalEnds.get('device')?.('skipped');
      return;
    }
    if (mode.value !== 'internal' || !run.value) {
      return;
    }
    const { tourId } = run.value;
    close();
    if (tourId === offeredTourId.value) {
      progress.skipOffer();
    }
  }

  /**
   * Shows a step of a tour that runs on another device. Showing the same step again changes nothing.
   * During a stream or a recording it shows nothing and says so: the caller tells the device.
   * A tour on the demo project ends, and its project closes: the device may open one of its own.
   */
  function show(next: ExternalTourStep): TourShowResult {
    if (blocked.value) {
      return { ok: false, reason: 'on-air' };
    }
    if (sameExternalStep(external.value, next)) {
      return { ok: true };
    }
    if (onDemo()) {
      close();
    }
    if (run.value && !external.value) {
      // Stops the pause after "Done": the tour must not go on under the external step.
      setRun(run.value);
    }
    tidyStep();
    external.value = { stepId: next.stepId, index: next.index, total: next.total, label: next.label };
    prepareStep();
    return { ok: true };
  }

  /** The tour of the other device ended. A tour of Studio that was put aside comes back on its step. */
  function stop(): void {
    if (!external.value) {
      return;
    }
    tidyStep();
    external.value = null;
    if (!run.value) {
      return;
    }
    const back = tour.value ? resumeRun(tour.value, run.value.stepId, facts, run.value.omitted) : null;
    if (back) {
      enter(back);
    } else {
      close();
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

  // A stream or a recording ends every tour, also the one put aside under an external step. The device does
  // not know about it, so its layer hears last, when the store is already without the tour.
  watch(blocked, (now) => {
    if (!now) {
      return;
    }
    const shown = external.value !== null;
    close();
    external.value = null;
    if (shown) {
      externalEnds.get('device')?.('on-air');
    }
  });

  // The demo project went away under the tour: another one took its place, or the page of Studio closed.
  watch(
    () => run.value !== null && tour.value?.project === 'demo' && demoProject.value?.isOpen() !== true,
    (gone) => {
      if (gone) {
        close();
      }
    },
  );

  /** Steps of a tour with their state now, for the list with the greyed ones. */
  function stepsOf(tourId: string): TourStepStatus[] {
    if (tour.value && run.value?.tourId === tourId) {
      return stepStatuses(tour.value, run.value.stepId, facts);
    }
    const target = tours.get(tourId);
    return target ? stepStatuses(tourNow(target, facts), progress.of(tourId).stepId, facts) : [];
  }

  return {
    mode,
    tour,
    step,
    bodyKey,
    widget,
    position,
    card,
    external,
    blocked,
    outputHeld,
    rehearsal,
    proposal,
    proposalPending,
    offeredTourId,
    available,
    demoTaken,
    demoFailed: computed(() => demoFailed.value),
    /** The user has read that the demo project did not open. */
    closeDemoFailure: () => {
      demoFailed.value = null;
    },
    stepsOf,
    start,
    resume,
    next,
    back,
    leave,
    finish,
    show,
    stop,
    registerTour: (value: Tour) => tours.register(value.id, value),
    /**
     * Names the one tour Studio proposes on the first entry. The others wait in the Help menu. The one who
     * shows `proposal` registers it: without that nobody could answer, and `proposalPending` would not end.
     */
    registerOffer: (tourId: string) => offers.register('first', { tourId }),
    /** Texts and anchors of the steps `show` names. */
    registerExternalStep: (value: TourStep) => externalSteps.register(value.id, value),
    registerRequirement: requirements.register,
    registerCondition: conditions.register,
    registerPreparation: preparations.register,
    registerWidget: widgets.register,
    /** Opens and closes the project of the tours with `project: 'demo'`. The one who has the projects registers it. */
    registerDemoProject: (project: TourDemoProject) => demoProjects.register('demo', project),
    /**
     * Says whether Studio streams or records. The one who knows is the studio layer. Only a real output counts:
     * a rehearsal must never come here, or it would end the tour that teaches it.
     */
    registerBroadcast: (read: () => TourBroadcast) => broadcasts.register('studio', read),
    /** Says whether the other device is in its tour, and what its step teaches. The one who calls `show` registers it. */
    registerDevice: (read: () => TourDevice) => devices.register('device', read),
    /**
     * Hears that Studio ended the tour of the other device: the user skipped it, or something went on air. The
     * one who calls `show` registers it, and tells the device. It does not hear `stop`, which the device itself
     * caused, nor a refusal, which `show` returns.
     */
    registerExternalEnd: (hear: (reason: ExternalTourEnd) => void) => externalEnds.register('device', hear),
  };
});
