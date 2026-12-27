import { describe, expect, it } from 'vitest';

import type { BridgeConnectionState } from '../../application/bridge-connection';
import { bridgeHello } from '../../models/bridge/examples.generated';
import { bridgeSectionAvailability } from './bridge-section-availability';

const connected: BridgeConnectionState = {
  status: 'connected',
  hello: bridgeHello.payload,
  session: { state: 'ready', revision: 1 },
  rtmp: null,
  devices: [],
  stats: [],
  sourceErrors: {},
  monitor: null,
  recording: null,
  benchmark: null,
  media: null,
  modules: null,
  plugins: null,
  hotkeys: null,
  windows: null,
};

describe('bridgeSectionAvailability', () => {
  it('always shows sections that do not need Bridge', () => {
    expect(bridgeSectionAvailability('picture', { status: 'offline', attempt: 2 })).toBe('local');
    expect(bridgeSectionAvailability('shortcuts', connected)).toBe('local');
  });

  it('hides Bridge sections until the session is usable', () => {
    for (const state of [
      { status: 'stopped' },
      { status: 'offline', attempt: 0 },
      { status: 'handshaking', hello: bridgeHello.payload },
      { ...connected, session: null },
      { ...connected, session: { state: 'connected' } },
    ] satisfies BridgeConnectionState[]) {
      expect(bridgeSectionAvailability('transmission', state)).toBe('offline');
    }
    expect(bridgeSectionAvailability('devices', connected)).toBe('shown');
  });

  it('names an incompatible Bridge', () => {
    expect(
      bridgeSectionAvailability('readout', {
        status: 'incompatible',
        bridgeVersion: '2.0.0',
        contract: { major: 2, minor: 0 },
      }),
    ).toBe('incompatible');
  });
});
