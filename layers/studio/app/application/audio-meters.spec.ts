import { describe, expect, it } from 'vitest';

import type { AudioLevels as BridgeAudioLevels } from '../models/bridge/contract.generated';
import type { Project } from '../models/project.domain';
import {
  assignLevels,
  audibleChannels,
  type AudioLevels,
  emptyAudioLevels,
  type MeterState,
  restingBridgeMeters,
  routeMeters,
  stepBridgeMeters,
  stepMeter,
} from './audio-meters';

const FRAME = 1000 / 60;
const reading = (rmsDb: number, peakDb = rmsDb) => ({ rmsDb, peakDb });

describe('stepMeter', () => {
  it('rises from the floor with the weight of one 60 Hz frame', () => {
    expect(stepMeter(undefined, reading(-20), 1000).rmsDb).toBeCloseTo(-34, 2);
  });

  it('falls slowly, and the same in one long step as in four short ones', () => {
    const start: MeterState = { rmsDb: -20, peakDb: -20, peakAt: 0, at: 0 };
    expect(stepMeter(start, reading(-60), FRAME).rmsDb).toBeCloseTo(-27.2, 2);
    expect(stepMeter(start, reading(-60), 4 * FRAME).rmsDb).toBeCloseTo(-41.92, 2);
  });

  it('gives one 66.667 ms step the numbers of four 16.667 ms steps, rising and falling', () => {
    for (const [from, target] of [
      [-20, -60],
      [-50, -10],
    ] as const) {
      const start: MeterState = { rmsDb: from, peakDb: from, peakAt: 0, at: 0 };
      const long = stepMeter(start, reading(target), 4 * FRAME);
      let short = start;
      for (let step = 1; step <= 4; step += 1) {
        short = stepMeter(short, reading(target), step * FRAME);
      }
      expect(long.rmsDb).toBeCloseTo(short.rmsDb, 2);
    }
  });

  it('leaves the RMS alone when no time has passed', () => {
    const start: MeterState = { rmsDb: -20, peakDb: -20, peakAt: 0, at: 500 };
    expect(stepMeter(start, reading(-60), 500).rmsDb).toBeCloseTo(-20, 2);
    expect(stepMeter(start, reading(-5), 500).rmsDb).toBeCloseTo(-20, 2);
  });

  it('holds a peak for 800 ms and lets a higher one replace it at once', () => {
    const first = stepMeter(undefined, reading(-30, -6), 1000);
    expect(first.peakDb).toBe(-6);
    expect(stepMeter(first, reading(-30), 1800).peakDb).toBe(-6);
    expect(stepMeter(first, reading(-30), 1801).peakDb).toBe(-30);
    expect(stepMeter(first, reading(-30, -2), 1100).peakDb).toBe(-2);
  });

  it('snaps to the reading when closer than 0.05 dB', () => {
    const start: MeterState = { rmsDb: -59.97, peakDb: -60, peakAt: 0, at: 0 };
    expect(stepMeter(start, reading(-60), FRAME).rmsDb).toBe(-60);
  });
});

const event = (partial: Partial<BridgeAudioLevels> = {}): BridgeAudioLevels => ({
  channels: [{ channelId: 'host', rmsDb: -20, peakDb: -10 }],
  master: { rmsDb: -20, peakDb: -10 },
  overlay: { rmsDb: -60, peakDb: -60 },
  reductions: [{ effectId: 'comp', db: -4 }],
  ...partial,
});

describe('stepBridgeMeters', () => {
  it('moves from rest with the weight of 66.667 ms', () => {
    const next = stepBridgeMeters(restingBridgeMeters(1000), event(), 1000 + 200 / 3);
    expect(next.channels.host?.rmsDb).toBeCloseTo(-20.6, 2);
    expect(next.master.rmsDb).toBeCloseTo(-20.6, 2);
    expect(next.reductions).toEqual({ comp: -4 });
    expect(next.stale).toBe(false);
  });

  it('drops a channel the event no longer lists', () => {
    const first = stepBridgeMeters(restingBridgeMeters(0), event(), 66);
    const second = stepBridgeMeters(first, event({ channels: [] }), 133);
    expect(Object.keys(second.channels)).toEqual([]);
  });

  it('rests at the floor with no channels and no reductions when stale', () => {
    const stale = restingBridgeMeters(5000, true);
    expect(stale.stale).toBe(true);
    expect(stale.master.rmsDb).toBe(-60);
    expect(stale.channels).toEqual({});
    expect(stale.reductions).toEqual({});
  });
});

describe('routeMeters', () => {
  const browser: AudioLevels = {
    ...emptyAudioLevels(),
    channels: { host: { rmsDb: -30, peakDb: -30 } },
    master: { rmsDb: -31, peakDb: -31 },
    overlay: { rmsDb: -12, peakDb: -6 },
    reductions: { comp: -9, overlayComp: -7 },
    chainError: 'broken',
  };
  const bridge = stepBridgeMeters(restingBridgeMeters(0), event(), 200 / 3);

  it('is the browser without Bridge readings', () => {
    expect(routeMeters({ browser, bridge: null, overlayFromBridge: false, overlayEffectIds: [] })).toBe(browser);
  });

  it('takes channels, master and reductions from Bridge and the overlay from the browser without overlay_sounds', () => {
    const routed = routeMeters({ browser, bridge, overlayFromBridge: false, overlayEffectIds: ['overlayComp'] });
    expect(routed.origin).toBe('bridge');
    expect(routed.channels.host?.rmsDb).toBeCloseTo(-20.6, 2);
    expect(routed.master.rmsDb).toBeCloseTo(-20.6, 2);
    expect(routed.overlay).toEqual({ rmsDb: -12, peakDb: -6 });
    expect(routed.reductions).toEqual({ comp: -4, overlayComp: -7 });
    expect(routed.chainError).toBe('broken');
  });

  it('takes the overlay and its reductions from Bridge with overlay_sounds', () => {
    const routed = routeMeters({ browser, bridge, overlayFromBridge: true, overlayEffectIds: ['overlayComp'] });
    expect(routed.overlay.rmsDb).toBe(bridge.overlay.rmsDb);
    expect(routed.reductions).toEqual({ comp: -4 });
  });

  it('shows the browser reading of a film Bridge does not deliver and lists it as a preview', () => {
    const withFilm: AudioLevels = {
      ...browser,
      channels: { ...browser.channels, film: { rmsDb: -18, peakDb: -9 } },
    };
    const routed = routeMeters({
      browser: withFilm,
      bridge,
      overlayFromBridge: false,
      overlayEffectIds: [],
      browserFilms: new Set(['film']),
    });
    expect(routed.channels.film).toEqual({ rmsDb: -18, peakDb: -9 });
    expect(routed.preview).toEqual(['film']);
    expect(routed.channels.host?.rmsDb).toBeCloseTo(-20.6, 2);
    expect(routed.master.rmsDb).toBeCloseTo(-20.6, 2);
    const without = routeMeters({ browser: withFilm, bridge, overlayFromBridge: false, overlayEffectIds: [] });
    expect(without.preview).toEqual([]);
    expect(without.channels.film).toBeUndefined();
  });

  it('shows the floor for a browser film the browser has no reading of yet', () => {
    const routed = routeMeters({
      browser,
      bridge,
      overlayFromBridge: false,
      overlayEffectIds: [],
      browserFilms: new Set(['film']),
    });
    expect(routed.channels.film).toEqual({ rmsDb: -60, peakDb: -60 });
  });

  it('carries the stale flag', () => {
    const routed = routeMeters({
      browser,
      bridge: restingBridgeMeters(0, true),
      overlayFromBridge: false,
      overlayEffectIds: [],
    });
    expect(routed.stale).toBe(true);
    expect(routed.channels).toEqual({});
  });
});

describe('assignLevels preview', () => {
  it('copies the preview list when it changes and keeps it when it does not', () => {
    const target = emptyAudioLevels();
    assignLevels(target, { ...emptyAudioLevels(), preview: ['film'] });
    expect(target.preview).toEqual(['film']);
    const kept = target.preview;
    assignLevels(target, { ...emptyAudioLevels(), preview: ['film'] });
    expect(target.preview).toBe(kept);
    assignLevels(target, emptyAudioLevels());
    expect(target.preview).toEqual([]);
  });
});

describe('assignLevels', () => {
  it('keeps the objects of readings that did not change', () => {
    const target = emptyAudioLevels();
    const next: AudioLevels = {
      ...emptyAudioLevels(),
      channels: { host: { rmsDb: -20, peakDb: -10 } },
      origin: 'bridge',
    };
    assignLevels(target, next);
    const host = target.channels.host;
    const master = target.master;
    assignLevels(target, { ...next, channels: { host: { rmsDb: -20, peakDb: -10 } }, master: { ...next.master } });
    expect(target.channels.host).toBe(host);
    expect(target.master).toBe(master);
    assignLevels(target, { ...next, channels: { host: { rmsDb: -18, peakDb: -10 } } });
    expect(target.channels.host).toBe(host);
    expect(host).toEqual({ rmsDb: -18, peakDb: -10 });
    assignLevels(target, { ...next, channels: {} });
    expect(target.channels).toEqual({});
    expect(target.origin).toBe('bridge');
  });
});

describe('audibleChannels', () => {
  const project = {
    scenes: [
      {
        id: 'scene',
        elements: [
          { type: 'audioVisual', channelId: 'visible', visibility: true },
          { type: 'audioVisual', channelId: 'hidden', visibility: false },
          { type: 'image', visibility: true },
        ],
      },
    ],
    audioMixer: {
      channels: [
        { id: 'everywhere', global: true },
        { id: 'visible', global: false },
        { id: 'hidden', global: false },
        { id: 'elsewhere', global: false },
      ],
    },
  } as unknown as Project;

  it('lists global channels and those with a visible audio layer', () => {
    expect(audibleChannels(project, 'scene').map((channel) => channel.id)).toEqual(['everywhere', 'visible']);
  });

  it('lists only global channels for a scene the document does not have', () => {
    expect(audibleChannels(project, 'other').map((channel) => channel.id)).toEqual(['everywhere']);
    expect(audibleChannels(project, null).map((channel) => channel.id)).toEqual(['everywhere']);
  });
});
