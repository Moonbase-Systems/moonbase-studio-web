import { computed, nextTick, reactive, readonly, ref, shallowRef, watch } from 'vue';

import { useTourStore } from '../../../tour/app/store/tour.store';
import {
  AUTO_SETUP_MARKER_KEY,
  AUTO_SETUP_MARKER_SEEN,
  type AutoSetupAnswers,
  autoSetupAvailability,
  autoSetupChanges,
  autoSetupRecordingActive,
  type AutoSetupStep,
  autoSetupStepCount,
  autoSetupStepNumber,
  defaultAnswers,
  measureBlockedBy,
  proposalRows,
  recommendationInput,
  uploadAnswered,
} from '../application/auto-setup';
import {
  benchmarkInputOf,
  checkMeasurement,
  type MeasureOutcome,
  measurePhase,
  refusedOutcome,
} from '../application/auto-setup-measure';
import { recommendStream } from '../application/stream-recommendation';
import type { BenchmarkStatePayload } from '../models/bridge/contract.generated';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { useStudioRecording } from './useStudioRecording';

const dialogOpen = ref(false);
/** The step the operator is on. `step` below moves on to the result when a run ends with one. */
const rawStep = ref<AutoSetupStep>('questions');
const answers = reactive<AutoSetupAnswers>(defaultAnswers(null));
const applyFailed = ref(false);
/** "Skip": the estimate is used even if Bridge holds a measurement. */
const skipped = ref(false);
/** The measuring step was shown in this dialog, so the step counter keeps its three steps. */
const measureVisited = ref(false);
/** Time for the age of a measurement. Set when the dialog moves, so the rules stay pure. */
const clock = ref(Date.now());

/**
 * One attempt to measure, as this tab sees it. `baseline` is the newest `benchmark.state` when the
 * step opened, because Bridge repeats an old result to every new socket. It is a shallow ref: the
 * comparison is by identity, and a proxy would never equal the store's object.
 */
const engaged = ref(false);
const baseline = shallowRef<BenchmarkStatePayload | null>(null);
const sending = ref(false);
const accepted = ref(false);
const refused = ref<MeasureOutcome | null>(null);
const stopping = ref(false);
/** A run this tab started and has not seen end. Only that one is cancelled when the dialog closes. */
let startedHere = false;
/** Where the dialog was opened from, to give focus back on close. */
let origin: 'offer' | 'menu' = 'menu';
const seen = ref(false);
let markerLoaded = false;

const loadMarker = (): void => {
  if (markerLoaded || typeof localStorage === 'undefined') {
    return;
  }
  markerLoaded = true;
  try {
    seen.value = localStorage.getItem(AUTO_SETUP_MARKER_KEY) === AUTO_SETUP_MARKER_SEEN;
  } catch {
    seen.value = false;
  }
};

const markSeen = (): void => {
  seen.value = true;
  try {
    localStorage.setItem(AUTO_SETUP_MARKER_KEY, AUTO_SETUP_MARKER_SEEN);
  } catch {
    // A private window keeps the marker only for this page.
  }
};

/**
 * State of the automatic setup dialog and its offer. The answers and the open dialog are shared by
 * every caller. The "seen" marker belongs to this browser and not to the project, like the preview
 * transport.
 */
export function useAutoSetup() {
  loadMarker();
  const store = useStudioSessionStore();
  const bridge = useBridgeConnectionStore();
  const recording = useStudioRecording();
  const tours = useTourStore();

  const availability = computed(() =>
    autoSetupAvailability({
      hasProject: store.project !== null,
      session: bridge.sessionState,
      recordingActive: autoSetupRecordingActive(recording.state.value, bridge.recording),
    }),
  );

  /** The Bridge run Studio may use as it is: the same card, less than a day old. */
  const earlier = computed(() => {
    const state = bridge.benchmark;
    if (!bridge.canBenchmark || state?.state !== 'completed' || !state.result) {
      return null;
    }
    const adapter = bridge.hello?.capabilities.renderer?.adapter ?? null;
    return checkMeasurement(state.result, { adapter, at: clock.value }) === 'usable' ? state.result : null;
  });
  /** What the rules read: the measurement, unless the operator skipped it. */
  const used = computed(() => (skipped.value ? null : earlier.value));

  const phase = computed(() =>
    measurePhase({
      available: bridge.canBenchmark,
      state: bridge.benchmark,
      baseline: baseline.value,
      engaged: engaged.value,
      sending: sending.value,
      accepted: accepted.value,
      refused: refused.value,
      blockedBy: measureBlockedBy(bridge.sessionState, bridge.recording),
    }),
  );

  /** The result follows the moment this tab's run ends with numbers. */
  const step = computed<AutoSetupStep>(() =>
    rawStep.value === 'measure' && phase.value.kind === 'completed' ? 'result' : rawStep.value,
  );
  const withMeasure = computed(() => bridge.canBenchmark || measureVisited.value);
  const stepNumber = computed(() => autoSetupStepNumber(step.value, withMeasure.value));
  const stepTotal = computed(() => autoSetupStepCount(withMeasure.value));

  const recommendation = computed(() => {
    const project = store.project;
    if (!project) {
      return null;
    }
    return recommendStream(
      recommendationInput({
        project,
        hello: bridge.hello,
        devices: bridge.devices,
        answers,
        benchmark: used.value ? benchmarkInputOf(used.value) : null,
        logicalCores: typeof navigator === 'undefined' ? null : navigator.hardwareConcurrency || null,
      }),
    );
  });

  /** When and on which card the numbers were taken, shown on the result. */
  const measured = computed(() =>
    used.value && recommendation.value?.basis === 'measured'
      ? { at: used.value.measuredAt, adapter: used.value.adapter }
      : null,
  );

  const rows = computed(() =>
    store.project && recommendation.value ? proposalRows(store.project, recommendation.value) : [],
  );

  const canContinue = computed(() => uploadAnswered(answers));
  /**
   * The offer card: once, with a project of the user open and nothing live or recording. The proposal of a tour comes
   * first in the same place.
   */
  const offerVisible = computed(
    () => !seen.value && !dialogOpen.value && !store.lent && availability.value.canApply && !tours.proposalPending,
  );

  /** Ends a run this tab started. Others' runs are left alone. */
  function cancelOwnRun(): void {
    if (!startedHere) {
      return;
    }
    startedHere = false;
    void bridge.cancelBenchmark();
  }

  // The newest state tells this tab what happened to its run, and whether one is going at all.
  watch(
    () => bridge.benchmark,
    (state) => {
      if (state?.state === 'running') {
        if (dialogOpen.value) {
          engaged.value = true;
          baseline.value = null;
        }
      } else if (startedHere && state && state !== baseline.value) {
        startedHere = false;
      }
    },
    // Every state counts, also when two arrive before the next tick.
    { flush: 'sync' },
  );
  watch(
    () => bridge.canBenchmark,
    (can) => {
      if (!can) {
        startedHere = false;
      }
    },
  );
  // Closing the dialog, by any way, ends the run this tab started.
  watch(dialogOpen, (isOpen) => {
    if (!isOpen) {
      cancelOwnRun();
    }
  });

  function enterMeasure(): void {
    clock.value = Date.now();
    const state = bridge.benchmark;
    engaged.value = state?.state === 'running';
    baseline.value = engaged.value ? null : state;
    sending.value = false;
    accepted.value = false;
    refused.value = null;
    stopping.value = false;
    measureVisited.value = true;
    rawStep.value = 'measure';
  }

  function open(from: 'offer' | 'menu' = 'menu'): void {
    origin = from;
    Object.assign(answers, defaultAnswers(store.project));
    rawStep.value = 'questions';
    skipped.value = false;
    measureVisited.value = false;
    engaged.value = false;
    baseline.value = null;
    sending.value = false;
    accepted.value = false;
    refused.value = null;
    stopping.value = false;
    startedHere = false;
    clock.value = Date.now();
    applyFailed.value = false;
    dialogOpen.value = true;
  }

  function close(): void {
    dialogOpen.value = false;
  }

  /**
   * Focus goes back to the offer's button when it opened the dialog and is still on screen, else
   * to the project menu button in the top bar. The offer card is removed once the setup is applied.
   */
  function returnFocus(): void {
    void nextTick(() => {
      const offer = origin === 'offer' ? document.querySelector<HTMLElement>('[data-auto-setup-offer-open]') : null;
      (offer ?? document.querySelector<HTMLElement>('[data-project-menu-trigger]'))?.focus();
    });
  }

  function dismissOffer(): void {
    markSeen();
  }

  /** A measurement Bridge still holds is used straight away. Otherwise the run is offered. */
  function next(): void {
    if (rawStep.value !== 'questions' || !canContinue.value) {
      return;
    }
    clock.value = Date.now();
    if (bridge.canBenchmark && !earlier.value) {
      enterMeasure();
    } else {
      rawStep.value = 'result';
    }
  }

  function back(): void {
    applyFailed.value = false;
    if (step.value === 'result' && withMeasure.value) {
      enterMeasure();
    } else {
      cancelOwnRun();
      rawStep.value = 'questions';
    }
  }

  /** Measure again, from the result. */
  function remeasure(): void {
    if (bridge.canBenchmark) {
      enterMeasure();
    }
  }

  /** Starts a run. The state that follows decides what the step shows. */
  async function measure(): Promise<void> {
    const kind = phase.value.kind;
    if (!bridge.canBenchmark || sending.value || kind === 'running' || kind === 'starting' || kind === 'blocked') {
      return;
    }
    skipped.value = false;
    refused.value = null;
    accepted.value = false;
    stopping.value = false;
    engaged.value = true;
    baseline.value = bridge.benchmark;
    sending.value = true;
    startedHere = true;
    const answer = await bridge.startBenchmark();
    sending.value = false;
    if (!answer.ok) {
      startedHere = false;
      refused.value = refusedOutcome(answer.error);
      return;
    }
    accepted.value = true;
  }

  /** Stops the run, whoever started it. The state says when it is over. */
  async function stop(): Promise<void> {
    if (stopping.value) {
      return;
    }
    stopping.value = true;
    await bridge.cancelBenchmark();
    stopping.value = false;
  }

  /** Goes on with the estimate. A run of this tab is stopped. */
  function skip(): void {
    cancelOwnRun();
    skipped.value = true;
    rawStep.value = 'result';
  }

  /** Goes on with the measurement Bridge holds. */
  function useEarlier(): void {
    skipped.value = false;
    rawStep.value = 'result';
  }

  /** One command, one undo step. Returns whether it was applied. */
  function apply(): boolean {
    const proposal = recommendation.value;
    if (!proposal || !availability.value.canApply) {
      return false;
    }
    const result = store.applyAutoSetup(autoSetupChanges(proposal));
    applyFailed.value = !result.ok;
    if (result.ok) {
      markSeen();
      dialogOpen.value = false;
    }
    return result.ok;
  }

  return {
    dialogOpen,
    step,
    stepNumber,
    stepTotal,
    phase,
    earlier,
    measured,
    stopping: readonly(stopping),
    answers,
    availability,
    recommendation,
    rows,
    canContinue,
    offerVisible,
    applyFailed: readonly(applyFailed),
    open,
    close,
    dismissOffer,
    returnFocus,
    next,
    back,
    remeasure,
    measure,
    stop,
    skip,
    useEarlier,
    apply,
  };
}
