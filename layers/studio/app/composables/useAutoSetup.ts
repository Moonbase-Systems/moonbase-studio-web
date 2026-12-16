import { computed, nextTick, reactive, readonly, ref } from 'vue';

import {
  AUTO_SETUP_MARKER_KEY,
  AUTO_SETUP_MARKER_SEEN,
  type AutoSetupAnswers,
  autoSetupAvailability,
  autoSetupChanges,
  type AutoSetupStep,
  defaultAnswers,
  proposalRows,
  recommendationInput,
  uploadAnswered,
} from '../application/auto-setup';
import { recommendStream } from '../application/stream-recommendation';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { useStudioRecording } from './useStudioRecording';

/** Recording states that already use the frame. */
const RECORDING_BUSY = ['preparing', 'recording', 'paused', 'finalizing'];

const dialogOpen = ref(false);
const step = ref<AutoSetupStep>('questions');
const answers = reactive<AutoSetupAnswers>(defaultAnswers(null));
const applyFailed = ref(false);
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

  const availability = computed(() =>
    autoSetupAvailability({
      hasProject: store.project !== null,
      session: bridge.sessionState,
      recordingActive: RECORDING_BUSY.includes(recording.state.value),
    }),
  );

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
        benchmark: null,
        logicalCores: typeof navigator === 'undefined' ? null : navigator.hardwareConcurrency || null,
      }),
    );
  });

  const rows = computed(() =>
    store.project && recommendation.value ? proposalRows(store.project, recommendation.value) : [],
  );

  const canContinue = computed(() => uploadAnswered(answers));
  /** The offer card: once, with a project open and nothing live or recording. */
  const offerVisible = computed(() => !seen.value && !dialogOpen.value && availability.value.canApply);

  function open(from: 'offer' | 'menu' = 'menu'): void {
    origin = from;
    Object.assign(answers, defaultAnswers(store.project));
    step.value = 'questions';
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

  function next(): void {
    if (step.value === 'questions' && canContinue.value) {
      step.value = 'result';
    }
  }

  function back(): void {
    step.value = 'questions';
    applyFailed.value = false;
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
    step: readonly(step),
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
    apply,
  };
}
