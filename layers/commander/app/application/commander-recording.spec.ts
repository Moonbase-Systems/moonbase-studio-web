import { describe, expect, it } from 'vitest';

import type { CommanderOutput } from '../models/commander-live.domain';
import { shownRecording } from './commander-recording';

const idle: CommanderOutput = { state: 'idle', canStart: true, canStop: false, since: null };

describe('the recording the Commander shows', () => {
  it.each([
    ['preparing', 'starting'],
    ['recording', 'live'],
    ['paused', 'live'],
    ['finalizing', 'stopping'],
  ] as const)('tells a browser recording that is %s, without steering it', (local, state) => {
    expect(shownRecording(idle, local)).toEqual({ state, canStart: false, canStop: false, since: null });
  });

  it.each(['idle', 'completed', 'error'] as const)(
    'leaves the recording of Bridge alone when the browser is %s',
    (local) => {
      expect(shownRecording(idle, local)).toBe(idle);
    },
  );

  it('puts the recording of Bridge first', () => {
    const live: CommanderOutput = { state: 'live', canStart: false, canStop: true, since: 5 };
    expect(shownRecording(live, 'recording')).toBe(live);
  });
});
