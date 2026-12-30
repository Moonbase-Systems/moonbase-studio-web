import type { RecordingControls } from './recording-controls';
import type { StreamControls } from './stream-controls';

/**
 * The rehearsal of the stream and the recording in a tutorial that teaches them. Only this tab knows them: nothing goes to
 * Bridge, no file is written, and what reports the real output never shows them.
 */
export type OutputRehearsal = {
  /** When it started, in ms of the clock. `null`: it does not run. */
  streamSince: number | null;
  recordingSince: number | null;
  /** The stream ran in this tutorial and was stopped. */
  streamEnded: boolean;
};

export type OutputRehearsalCommand = { output: 'stream' | 'recording'; command: 'start' | 'stop' };

export const NO_REHEARSAL: OutputRehearsal = { streamSince: null, recordingSince: null, streamEnded: false };

/** A command that changes nothing gives the same object back. */
export const rehearse = (
  rehearsal: OutputRehearsal,
  { output, command }: OutputRehearsalCommand,
  now: number,
): OutputRehearsal => {
  const since = output === 'stream' ? rehearsal.streamSince : rehearsal.recordingSince;
  if ((command === 'start') === (since !== null)) {
    return rehearsal;
  }
  const next = command === 'start' ? now : null;
  return output === 'stream'
    ? { ...rehearsal, streamSince: next, streamEnded: command === 'stop' }
    : { ...rehearsal, recordingSince: next };
};

/** The buttons of the stream while it is rehearsed. They need no Bridge and no address. */
export const rehearsalStreamControls = ({ streamSince }: OutputRehearsal): StreamControls => {
  const live = streamSince !== null;
  return {
    active: live,
    transport: live ? 'live' : 'idle',
    status: live ? 'live' : 'idle',
    canStart: !live,
    canResume: false,
    canStop: live,
  };
};

/** The buttons of the recording while it is rehearsed: those of the recording of Bridge, for every set-up. */
export const rehearsalRecordingControls = ({ streamSince, recordingSince }: OutputRehearsal): RecordingControls => {
  const active = recordingSince !== null;
  return {
    target: 'bridge',
    active,
    status: active ? 'recording' : 'idle',
    canStart: !active,
    canStop: active,
    showStart: streamSince !== null && !active,
  };
};

/** During a tutorial no real stream starts from this tab, also not from a key of the Commander. */
export const heldStreamControls = (controls: StreamControls): StreamControls => ({
  ...controls,
  canStart: false,
  canResume: false,
});

/** The same for the recording of Bridge. */
export const heldRecordingControls = (controls: RecordingControls): RecordingControls => ({
  ...controls,
  canStart: false,
});
