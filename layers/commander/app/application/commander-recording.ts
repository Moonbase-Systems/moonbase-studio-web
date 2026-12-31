import type { RecordingState } from '../../../studio/app/infrastructure/recording/recording-engine';
import type { CommanderOutput } from '../models/commander-live.domain';

const LOCAL_STATES: Partial<Record<RecordingState, CommanderOutput['state']>> = {
  preparing: 'starting',
  recording: 'live',
  paused: 'live',
  finalizing: 'stopping',
};

/**
 * The recording the Commander shows: the one of Bridge, else the one of the browser. The device starts no demo and
 * no tutorial during either. The controls steer only the recording of Bridge.
 */
export const shownRecording = (bridge: CommanderOutput, local: RecordingState): CommanderOutput => {
  const state = LOCAL_STATES[local];
  return bridge.state !== 'idle' || state === undefined
    ? bridge
    : { state, canStart: false, canStop: false, since: null };
};
