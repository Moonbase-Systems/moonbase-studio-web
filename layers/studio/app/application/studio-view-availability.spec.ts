import { describe, expect, it } from 'vitest';

import { bridgeHello } from '../models/bridge/examples.generated';
import type { BridgeConnectionState } from './bridge-connection';
import { studioViewAvailability } from './studio-view-availability';

const connected = (features: string[]): BridgeConnectionState => ({
  status: 'connected',
  hello: {
    ...bridgeHello.payload,
    capabilities: { ...bridgeHello.payload.capabilities, features },
  } as never,
  session: null,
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
});

describe('studioViewAvailability', () => {
  it('opens for a connected Bridge without the director flag when it is not required', () => {
    expect(studioViewAvailability(connected([]), false)).toBe('available');
  });

  it('asks for the director flag when required', () => {
    expect(studioViewAvailability(connected([]), true)).toBe('no-director');
    expect(studioViewAvailability(connected(['director']), true)).toBe('available');
  });

  it('does not require the director flag by default', () => {
    expect(studioViewAvailability(connected([]))).toBe('available');
  });

  it('reports an incompatible Bridge', () => {
    expect(
      studioViewAvailability({ status: 'incompatible', bridgeVersion: '9.0.0', contract: { major: 9, minor: 0 } }),
    ).toBe('incompatible');
  });

  it.each([
    { status: 'offline', attempt: 1 },
    { status: 'stopped' },
    { status: 'connecting', health: {} },
    { status: 'handshaking', hello: bridgeHello.payload },
  ] as unknown as BridgeConnectionState[])('treats %j as offline', (state) => {
    expect(studioViewAvailability(state)).toBe('offline');
  });
});
