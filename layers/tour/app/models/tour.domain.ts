/** Side of the anchor the step card prefers. */
export type TourPlacement = 'top' | 'right' | 'bottom' | 'left';

/**
 * One step of a tour. The engine knows other layers only by the names in `prepare`, `waitFor`, `requires` and
 * `widget`.
 */
export type TourStep = {
  id: string;
  /** Value of the `data-tour` attribute of the element. Without it the card stands in the middle. */
  anchor?: string;
  /** Stands in while no element of `anchor` can be seen, for example the button that opens its list. */
  fallbackAnchor?: string;
  titleKey: string;
  bodyKey: string;
  /** Another text of the body while a requirement is met, for example for a key that does the same. */
  bodyWhen?: { requires: string; bodyKey: string };
  placement?: TourPlacement;
  /**
   * Name of a preparation. It brings the anchor on screen when the step opens, for example unfolds a list.
   * A step whose preparation nobody registered opens as it is.
   */
  prepare?: string;
  /** Name of a condition. The step waits until it holds. */
  waitFor?: string;
  /** The tour goes without this step when its action is already done as the tour opens. Needs `waitFor`. */
  omitIfDone?: boolean;
  /** Name of a widget: controls shown in the card, under the text. Without a registered one the card has only text. */
  widget?: string;
  /** Names of requirements. The tour passes over the step while one of them is not met. */
  requires?: readonly string[];
  /**
   * Id of an earlier step. A tour left on this one is resumed there: what this step shows was made in that one
   * and ended with the tour.
   */
  resumeAt?: string;
};

export type Tour = {
  id: string;
  /** Text key of the name in the Help menu. */
  nameKey: string;
  steps: readonly TourStep[];
  /**
   * `demo`: the tour runs on the demo project (`registerDemoProject`), and the project of the user comes back after
   * it. A step of another device ends such a tour instead of putting it aside.
   */
  project: 'current' | 'demo';
  /**
   * The tour teaches the output: while it runs, start and stop of the stream and the recording are a rehearsal.
   * In every other tour these controls do nothing.
   */
  rehearsal?: boolean;
};

/**
 * How the current step stands.
 *
 * - `info`: nothing to do, Next goes on.
 * - `waiting`: the action is not done yet.
 * - `done`: the action was already done when the step opened. Next goes on.
 * - `just-done`: the action was done in this step. The tour goes on by itself after a moment.
 */
export type TourStepPhase = 'info' | 'waiting' | 'done' | 'just-done';

/** A tour in progress, in the internal mode. */
export type TourRun = {
  tourId: string;
  stepId: string;
  phase: TourStepPhase;
  /** Steps this run goes without (`omitIfDone`). Fixed when it opens, so the numbers do not jump. */
  omitted: readonly string[];
};

/** A step shown for a tour that runs elsewhere, for example on the Commander. */
export type ExternalTourStep = {
  stepId: string;
  /** Place in that tour, from 1. */
  index: number;
  total: number;
  /** Text of the card that says which device runs the tour. Already translated. */
  label: string;
};

export type TourMode = 'none' | 'internal' | 'external';

/** One row of the list of steps. */
export type TourStepStatus = {
  step: TourStep;
  /** Place in the tour, from 1. Steps that are not available count too. */
  position: number;
  current: boolean;
  available: boolean;
  /** Text key of the reason. `null` for an available step and for a requirement nobody registered. */
  reasonKey: string | null;
};

/** What stands in the place of the proposal: the proposal itself, or the answer to "Turn off hints". */
export type TourProposal = 'tour' | 'hints-off';

/** What is on air now. No tour starts during either, and either ends the tour that runs. */
export type TourBroadcast = { streaming: boolean; recording: boolean };

/** What the other device says about its own tour. */
export type TourDevice = {
  /** It is in its tour, also when Studio shows no step of it. */
  touring: boolean;
  /** Its step now teaches the output. Counts only while `touring`. */
  rehearsal: boolean;
};

export type TourStartRefusal =
  /** A stream or a recording is running. */
  | 'on-air'
  /** A tour of another device is shown. */
  | 'external'
  | 'unknown-tour'
  /** The tour needs the demo project, and nobody registered how to open it. */
  | 'no-demo-project'
  /** Something else runs on a demo project now. */
  | 'demo-project-taken'
  /** No step can be done now. */
  | 'no-step';

/**
 * `ok` for a tour on the demo project means that the project is being opened. The tour starts after that, and does
 * not when the project did not open.
 */
export type TourStartResult = { ok: true } | { ok: false; reason: TourStartRefusal };

/** Whether Studio shows the step of the other device. It does not during a stream or a recording. */
export type TourShowResult = { ok: true } | { ok: false; reason: 'on-air' };

/** Why Studio itself ended the tour of the other device: a stream or a recording started, or the user skipped it. */
export type ExternalTourEnd = 'on-air' | 'skipped';

export type TourProgressStatus = 'not-started' | 'in-progress' | 'completed';

export type TourProgress = {
  /** Step to come back to. `null` when the tour is not in progress. */
  stepId: string | null;
  /** The tour was finished at least once. Starting it again does not clear this. */
  completed: boolean;
};

/** What is kept about the tours. */
export type TourProgressRecord = {
  tours: Readonly<Record<string, TourProgress>>;
  /** "Turn off hints": Studio proposes no tour. Every tour still starts from the Help menu. */
  hintsOff: boolean;
  offerSkipped: boolean;
};
