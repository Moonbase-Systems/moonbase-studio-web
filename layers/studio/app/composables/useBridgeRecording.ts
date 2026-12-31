import { computed, ref, watch } from 'vue';

import { isRecordingBusy } from '../application/bridge-connection';
import { heldRecordingControls, rehearsalRecordingControls } from '../application/output-rehearsal';
import {
  type PendingRecordingCommand,
  type RecordingControls,
  recordingControls,
} from '../application/recording-controls';
import { recordingCommandFailure, type RecordingFailure, recordingFailure } from '../application/recording-errors';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../store/bridge-project-sync.store';
import { useOutputRehearsalStore } from '../store/output-rehearsal.store';
import { useStudioRecording } from './useStudioRecording';

/** Local recorder states that hold the camera and the canvas. */
const LOCAL_BUSY = ['preparing', 'recording', 'paused', 'finalizing'];

/** Shared by the top bar and the recording status: both send commands and see one pending answer. */
const pending = ref<PendingRecordingCommand>(null);
/** The answer to the last command was a refusal. Cleared by the next command. */
const commandFailure = ref<RecordingFailure | null>(null);
/** `since` of the state whose notice the operator closed. A newer state brings its notice back. */
const closedSince = ref<string | null>(null);

/** Opening the folder has its own wait and its own error: the notice of a recording has a Retry. */
const openFolderPending = ref(false);
/** Why the last attempt to open the folder failed: Bridge refused (no folder yet), or did not answer. */
const openFolderError = ref<'missing' | 'no_answer' | null>(null);

/**
 * The file this tab saw close. Bridge names its last file for good (`file` after `stopping`), so a
 * fresh tab would show a recording from last week. Only a stop seen here is news.
 */
const saved = ref<{ file: string; folder: string | null } | null>(null);

/** What the operator is told after the file closed, or when it could not be written. */
export type RecordingNotice =
  | { kind: 'saved'; file: string; folder: string | null }
  | { kind: 'error'; failure: RecordingFailure };

/**
 * The recording Bridge writes to a file (contract 1.9): its buttons, its state, and its notice.
 *
 * This is not the browser recorder in `useStudioRecording`. While Bridge advertises the feature,
 * the Record button of the transport control belongs to Bridge, unless a browser recording is
 * already running.
 *
 * While a tour teaches the output, all of it belongs to the rehearsal: no file is written, here or in Bridge.
 */
export function useBridgeRecording() {
  const bridge = useBridgeConnectionStore();
  const projectSync = useBridgeProjectSyncStore();
  const local = useStudioRecording();
  const rehearsal = useOutputRehearsalStore();

  const streamActive = computed(() => bridge.sessionState === 'running' || bridge.sessionState === 'stopping');

  const real = computed<RecordingControls>(() =>
    recordingControls({
      canRecord: bridge.canRecord,
      session: bridge.sessionState,
      recording: bridge.recording,
      inSync: projectSync.inSync,
      localActive: LOCAL_BUSY.includes(local.state.value),
      streamActive: streamActive.value,
      pending: pending.value,
    }),
  );

  const controls = computed<RecordingControls>(() => {
    if (rehearsal.active) {
      return rehearsalRecordingControls(rehearsal.state);
    }
    return rehearsal.held ? heldRecordingControls(real.value) : real.value;
  });

  const state = computed(() => (bridge.canRecord && !rehearsal.active ? bridge.recording : null));
  const file = computed(() => state.value?.file ?? null);
  const folder = computed(() => state.value?.folder ?? null);
  const lowDisk = computed(() => controls.value.active && Boolean(state.value?.lowDisk));
  /** Start of the file being written, for the clock. */
  const recordingSince = computed(() => {
    if (rehearsal.active) {
      return rehearsal.state.recordingSince;
    }
    return state.value?.state === 'recording' ? Date.parse(state.value.since) || null : null;
  });

  const notice = computed<RecordingNotice | null>(() => {
    const current = state.value;
    if (!bridge.canRecord || rehearsal.active || controls.value.active) {
      return null;
    }
    if (commandFailure.value) {
      return { kind: 'error', failure: commandFailure.value };
    }
    if (current?.state === 'idle' && saved.value) {
      return { kind: 'saved', ...saved.value };
    }
    if (!current || current.since === closedSince.value) {
      return null;
    }
    if (current.state === 'error') {
      return {
        kind: 'error',
        failure: recordingFailure(current.error) ?? { reason: 'unknown', encoder: null, freeBytes: null },
      };
    }
    return null;
  });

  watch(
    () => state.value?.state,
    (next, previous) => {
      const current = state.value;
      if (isRecordingBusy({ state: previous ?? 'idle' }) && next === 'idle' && current?.file) {
        saved.value = { file: current.file, folder: current.folder ?? null };
      } else if (isRecordingBusy({ state: next ?? 'idle' })) {
        saved.value = null;
      }
    },
  );

  // A refusal belongs to the attempt. Once a file is open, it is old news.
  watch(
    () => controls.value.active,
    (active) => {
      if (active) {
        commandFailure.value = null;
      }
    },
  );

  async function send(command: 'start' | 'stop') {
    if (rehearsal.active) {
      rehearsal.run({ output: 'recording', command });
      return;
    }
    if (pending.value) {
      return;
    }
    pending.value = command;
    commandFailure.value = null;
    const type = command === 'start' ? 'recording.start' : 'recording.stop';
    const result = await bridge.send(type, {});
    pending.value = null;
    if (!result.ok) {
      console.warn(`[bridge] ${type} failed`, result.error);
      commandFailure.value = recordingCommandFailure(result.error);
    }
  }

  /** Bridge may be asked to open its folder: the flag, and no request still waiting. */
  const canOpenFolder = computed(() => bridge.canOpenRecordingFolder && !openFolderPending.value);

  /**
   * Opens Bridge's recording folder on the machine Bridge runs on. The command carries nothing:
   * Bridge opens its own folder. A refusal usually means the folder is not made yet (it is made by
   * the first recording).
   */
  async function openFolder() {
    if (!canOpenFolder.value) {
      return;
    }
    openFolderPending.value = true;
    openFolderError.value = null;
    const result = await bridge.send('recording.openFolder', {});
    openFolderPending.value = false;
    if (!result.ok) {
      console.warn('[bridge] recording.openFolder failed', result.error);
      openFolderError.value = result.error.kind === 'rejected' ? 'missing' : 'no_answer';
    }
  }

  function start() {
    if (controls.value.canStart) {
      void send('start');
    }
  }

  function stop() {
    if (controls.value.canStop) {
      void send('stop');
    }
  }

  /** Record belongs to Bridge: it writes Program to a file, not the scene edited here. */
  const recordsProgram = computed(() => real.value.target === 'bridge');
  /** The transport control's Record button waits while Bridge cannot start a file. */
  const recordDisabled = computed(
    () => (rehearsal.active || rehearsal.held || recordsProgram.value) && !controls.value.canStart,
  );

  /**
   * The transport control's Record button. The flag decides who records: Bridge with it, the
   * browser (`startLocal`) without it, or while a browser recording is already running.
   */
  function record(startLocal: () => void) {
    if (rehearsal.active || recordsProgram.value) {
      start();
    } else if (!rehearsal.held) {
      startLocal();
    }
  }

  /** Closes the notice. The state stays what Bridge says it is. */
  function closeNotice() {
    commandFailure.value = null;
    saved.value = null;
    closedSince.value = state.value?.since ?? null;
  }

  return {
    controls,
    state,
    file,
    folder,
    lowDisk,
    recordingSince,
    notice,
    pending,
    canOpenFolder,
    openFolder,
    openFolderPending,
    openFolderError,
    recordsProgram,
    recordDisabled,
    record,
    start,
    stop,
    closeNotice,
  };
}
