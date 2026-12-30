import { describe, expect, it } from 'vitest';

import {
  heldRecordingControls,
  heldStreamControls,
  NO_REHEARSAL,
  rehearsalRecordingControls,
  rehearsalStreamControls,
  rehearse,
} from './output-rehearsal';

describe('output rehearsal', () => {
  it('starts and stops the stream of the rehearsal', () => {
    const live = rehearse(NO_REHEARSAL, { output: 'stream', command: 'start' }, 100);
    expect(live).toEqual({ streamSince: 100, recordingSince: null, streamEnded: false });
    expect(rehearsalStreamControls(live)).toMatchObject({
      active: true,
      status: 'live',
      canStart: false,
      canStop: true,
    });

    const ended = rehearse(live, { output: 'stream', command: 'stop' }, 200);
    expect(ended).toEqual({ streamSince: null, recordingSince: null, streamEnded: true });
    expect(rehearsalStreamControls(ended)).toMatchObject({ active: false, status: 'idle', canStart: true });
    expect(rehearse(ended, { output: 'stream', command: 'start' }, 300).streamEnded).toBe(false);
  });

  it('records beside the stream', () => {
    const live = rehearse(NO_REHEARSAL, { output: 'stream', command: 'start' }, 100);
    expect(rehearsalRecordingControls(live)).toMatchObject({ showStart: true, canStart: true, canStop: false });
    const both = rehearse(live, { output: 'recording', command: 'start' }, 200);
    expect(both).toEqual({ streamSince: 100, recordingSince: 200, streamEnded: false });
    expect(rehearsalRecordingControls(both)).toMatchObject({ active: true, status: 'recording', canStop: true });
  });

  it('changes nothing for a command that does not fit', () => {
    expect(rehearse(NO_REHEARSAL, { output: 'stream', command: 'stop' }, 100)).toBe(NO_REHEARSAL);
    const recording = rehearse(NO_REHEARSAL, { output: 'recording', command: 'start' }, 100);
    expect(rehearse(recording, { output: 'recording', command: 'start' }, 200)).toBe(recording);
  });

  it('starts nothing real in a tutorial', () => {
    const stream = { ...rehearsalStreamControls(NO_REHEARSAL), canResume: true };
    expect(heldStreamControls(stream)).toMatchObject({ canStart: false, canResume: false });
    expect(heldRecordingControls(rehearsalRecordingControls(NO_REHEARSAL)).canStart).toBe(false);
  });
});
