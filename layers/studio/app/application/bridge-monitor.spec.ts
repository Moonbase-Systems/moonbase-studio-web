import { describe, expect, it } from 'vitest';

import type { Asset } from '../models/asset.domain';
import { bridgeHello, health, sessionState } from '../models/bridge/examples.generated';
import { type AudioSource, BROWSER_TAB_AUDIO_DEVICE_ID, type Source } from '../models/source.domain';
import type { BridgeConnectionState } from './bridge-connection';
import {
  channelMonitorsInBrowser,
  initialMonitorSplit,
  MONITOR_HOLD_MS,
  type MonitorSplit,
  nextMonitorSplit,
  sourceMonitorsOnBridge,
} from './bridge-monitor';

const PROJECT = sessionState.payload.projectId ?? 'project-1';

const connected = (
  options: { features?: string[]; projectId?: string | null; session?: boolean } = {},
): BridgeConnectionState => ({
  status: 'connected',
  hello: {
    ...bridgeHello.payload,
    capabilities: {
      ...bridgeHello.payload.capabilities,
      features: options.features ?? ['audio_monitor'],
    },
  },
  session:
    options.session === false
      ? null
      : { ...sessionState.payload, projectId: options.projectId === undefined ? PROJECT : options.projectId },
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

const offline = (attempt: number): BridgeConnectionState => ({ status: 'offline', attempt });
const stopped: BridgeConnectionState = { status: 'stopped' };
const incompatible: BridgeConnectionState = {
  status: 'incompatible',
  bridgeVersion: '2.0.0',
  contract: { major: 2, minor: 0 },
};
const connecting: BridgeConnectionState = { status: 'connecting', health };
const handshaking: BridgeConnectionState = { status: 'handshaking', hello: bridgeHello.payload };

const bridgePlays: MonitorSplit = { player: 'bridge', systemAudio: false, overlaySounds: false, visualAudio: false };
const browserPlays: MonitorSplit = initialMonitorSplit;

const step = (
  previous: MonitorSplit,
  from: BridgeConnectionState,
  to: BridgeConnectionState,
  projectId: string | null = PROJECT,
) => nextMonitorSplit({ previous, from, to, projectId });

describe('nextMonitorSplit', () => {
  it('starts with the browser', () => {
    expect(initialMonitorSplit).toEqual({
      player: 'browser',
      systemAudio: false,
      overlaySounds: false,
      visualAudio: false,
    });
    expect(MONITOR_HOLD_MS).toBe(10_000);
  });

  it('gives the browser stopped and incompatible', () => {
    expect(step(bridgePlays, connected(), stopped).player).toBe('browser');
    expect(step(bridgePlays, connected(), incompatible).player).toBe('browser');
  });

  it('leaves the page just loaded to Bridge', () => {
    expect(step(browserPlays, stopped, offline(0)).player).toBe('bridge');
  });

  it('keeps the player right after a closed socket', () => {
    expect(step(bridgePlays, connected(), offline(1)).player).toBe('bridge');
    expect(step(browserPlays, connected(), offline(1)).player).toBe('browser');
    expect(step(bridgePlays, handshaking, offline(1)).player).toBe('bridge');
  });

  it('gives the browser a failed probe and the step after incompatible', () => {
    expect(step(bridgePlays, offline(1), offline(2)).player).toBe('browser');
    expect(step(bridgePlays, offline(0), offline(1)).player).toBe('browser');
    expect(step(bridgePlays, incompatible, offline(1)).player).toBe('browser');
  });

  it('keeps the player while connecting and handshaking', () => {
    expect(step(bridgePlays, offline(1), connecting).player).toBe('bridge');
    expect(step(bridgePlays, connecting, handshaking).player).toBe('bridge');
    expect(step(browserPlays, connecting, handshaking).player).toBe('browser');
  });

  it('plays from Bridge when it has audio_monitor and this tab project', () => {
    expect(step(browserPlays, handshaking, connected()).player).toBe('bridge');
  });

  it('plays from the browser without audio_monitor', () => {
    expect(step(bridgePlays, handshaking, connected({ features: ['audio_mix'] })).player).toBe('browser');
  });

  it('plays from the browser when Bridge has another project or none', () => {
    expect(step(bridgePlays, handshaking, connected({ projectId: 'other' })).player).toBe('browser');
    expect(step(bridgePlays, handshaking, connected({ projectId: null })).player).toBe('browser');
    expect(step(bridgePlays, handshaking, connected(), null).player).toBe('browser');
  });

  it('keeps the player until the session arrives', () => {
    expect(step(bridgePlays, handshaking, connected({ session: false })).player).toBe('bridge');
    expect(step(browserPlays, handshaking, connected({ session: false })).player).toBe('browser');
  });

  it('follows the project id of the tab while connected', () => {
    expect(step(bridgePlays, connected(), connected(), 'another-tab').player).toBe('browser');
    expect(step(browserPlays, connected(), connected()).player).toBe('bridge');
  });

  it('takes the flags from the features and keeps them while the connection is down', () => {
    const features = ['audio_monitor', 'system_audio', 'overlay_sounds'];
    const split = step(browserPlays, handshaking, connected({ features }));
    expect(split).toEqual({ player: 'bridge', systemAudio: true, overlaySounds: true, visualAudio: false });
    expect(step(split, connected({ features }), offline(1))).toEqual(split);
    expect(step(split, offline(1), offline(2))).toEqual({ ...split, player: 'browser' });
    expect(step(split, connected({ features }), stopped)).toEqual({ ...split, player: 'browser' });
    expect(step(split, handshaking, connected({ features: ['audio_monitor'] }))).toEqual({
      player: 'bridge',
      systemAudio: false,
      overlaySounds: false,
      visualAudio: false,
    });
  });

  it('gives the browser no step in connected, closed, offline 1, connecting, connected', () => {
    const states = [connected(), offline(1), connecting, handshaking, connected()];
    let split = bridgePlays;
    let from: BridgeConnectionState = connected();
    for (const to of states) {
      split = step(split, from, to);
      expect(split.player).toBe('bridge');
      from = to;
    }
  });

  it('gives the browser a second failed probe in a row', () => {
    let split = step(bridgePlays, connected(), offline(1));
    expect(split.player).toBe('bridge');
    split = step(split, offline(1), offline(2));
    expect(split.player).toBe('browser');
  });
});

const audio = (id: string, fields: Partial<AudioSource> = {}): AudioSource => ({
  id,
  name: id,
  type: 'audio',
  ...fields,
});

const asset = (id: string, location: Asset['location'], sha256?: string): Asset => ({
  id,
  name: id,
  type: 'audio',
  location,
  availability: 'available',
  ...(sha256 === undefined ? {} : { metadata: { sha256 } }),
});

const DIGEST = 'a'.repeat(64);
const assets: Asset[] = [
  asset('local', { kind: 'storageKey', key: 'local/1' }, DIGEST),
  asset('no-digest', { kind: 'storageKey', key: 'local/2' }),
  asset('bad-digest', { kind: 'storageKey', key: 'local/3' }, 'XYZ'),
  asset('remote', { kind: 'remoteUrl', url: 'https://example.com/a.mp3' }, DIGEST),
];

describe('sourceMonitorsOnBridge', () => {
  const split: MonitorSplit = { player: 'bridge', systemAudio: false, overlaySounds: false, visualAudio: false };

  it('takes microphones and leaves files and the browser tab to the browser', () => {
    expect(sourceMonitorsOnBridge(audio('mic', { deviceId: 'mic-1' }), split)).toBe(true);
    expect(sourceMonitorsOnBridge(audio('default', { deviceId: 'default' }), split)).toBe(true);
    expect(sourceMonitorsOnBridge(audio('file', { assetId: 'asset-1' }), split)).toBe(false);
    expect(sourceMonitorsOnBridge(audio('file', { assetId: 'asset-1', deviceId: 'mic-1' }), split)).toBe(false);
    expect(sourceMonitorsOnBridge(audio('none'), split)).toBe(false);
    expect(sourceMonitorsOnBridge(audio('tab', { deviceId: BROWSER_TAB_AUDIO_DEVICE_ID }), split)).toBe(false);
  });

  it('takes a file Bridge can play once it plays overlay sounds', () => {
    const withSounds: MonitorSplit = { ...split, overlaySounds: true, visualAudio: false };
    const file = audio('file', { assetId: 'local' });
    expect(sourceMonitorsOnBridge(file, withSounds, assets)).toBe(true);
    expect(sourceMonitorsOnBridge(file, split, assets)).toBe(false);
    expect(sourceMonitorsOnBridge(file, browserPlays, assets)).toBe(false);
    expect(sourceMonitorsOnBridge(file, withSounds)).toBe(false);
  });

  it('leaves the sound of a video layer to the browser unless Bridge mixes it and has the file', () => {
    const clip = {
      id: 'clip',
      name: 'Clip',
      type: 'animation',
      mediaKind: 'video',
      assetId: 'local',
    } as unknown as Source;
    const withVisual: MonitorSplit = { ...split, visualAudio: true };
    expect(sourceMonitorsOnBridge(clip, withVisual, assets, true)).toBe(true);
    expect(sourceMonitorsOnBridge(clip, split, assets, true)).toBe(false);
    expect(sourceMonitorsOnBridge(clip, { ...withVisual, player: 'browser' }, assets, true)).toBe(false);
    expect(sourceMonitorsOnBridge(clip, withVisual, [], true)).toBe(false);
    const remote = { ...clip, assetId: 'remote' } as Source;
    expect(sourceMonitorsOnBridge(remote, withVisual, assets, true)).toBe(false);
  });

  it('leaves a film to the browser until Bridge proves it delivers the film', () => {
    const clip = {
      id: 'clip',
      name: 'Clip',
      type: 'animation',
      mediaKind: 'video',
      assetId: 'local',
    } as unknown as Source;
    const withVisual: MonitorSplit = { ...split, visualAudio: true };
    expect(sourceMonitorsOnBridge(clip, withVisual, assets)).toBe(false);
    expect(sourceMonitorsOnBridge(clip, withVisual, assets, false)).toBe(false);
    expect(channelMonitorsInBrowser(['clip'], [clip], withVisual, assets)).toBe(true);
    expect(channelMonitorsInBrowser(['clip'], [clip], withVisual, assets, true)).toBe(false);
  });

  it('keeps a file without a digest, a remote file and an unknown asset in the browser', () => {
    const withSounds: MonitorSplit = { ...split, overlaySounds: true, visualAudio: false };
    for (const assetId of ['no-digest', 'remote', 'bad-digest', 'unknown']) {
      expect(sourceMonitorsOnBridge(audio('file', { assetId }), withSounds, assets), assetId).toBe(false);
    }
  });

  it('does not take a source with a device and a file, because Bridge plays the device', () => {
    const withSounds: MonitorSplit = { ...split, overlaySounds: true, visualAudio: false };
    expect(sourceMonitorsOnBridge(audio('both', { assetId: 'local', deviceId: 'mic-1' }), withSounds, assets)).toBe(
      false,
    );
  });

  it('leaves everything to the browser while it plays', () => {
    expect(sourceMonitorsOnBridge(audio('mic', { deviceId: 'mic-1' }), browserPlays)).toBe(false);
  });

  it('takes system audio only with system_audio', () => {
    const system = audio('system', { deviceId: 'system' });
    expect(sourceMonitorsOnBridge(system, split)).toBe(false);
    expect(sourceMonitorsOnBridge(system, { ...split, systemAudio: true })).toBe(true);
  });

  it('ignores sources that are not audio', () => {
    const text = { id: 'text', name: 'text', type: 'text' } as unknown as Source;
    expect(sourceMonitorsOnBridge(text, split)).toBe(false);
  });
});

describe('channelMonitorsInBrowser', () => {
  const sources: Source[] = [
    audio('mic', { deviceId: 'mic-1' }),
    audio('file', { assetId: 'asset-1' }),
    audio('tab', { deviceId: BROWSER_TAB_AUDIO_DEVICE_ID }),
    audio('system', { deviceId: 'system' }),
  ];
  const split: MonitorSplit = { player: 'bridge', systemAudio: false, overlaySounds: false, visualAudio: false };

  it('keeps everything in the browser while it plays', () => {
    expect(channelMonitorsInBrowser(['mic'], sources, browserPlays)).toBe(true);
  });

  it('moves a microphone channel to Bridge', () => {
    expect(channelMonitorsInBrowser(['mic'], sources, split)).toBe(false);
  });

  it('moves a channel with a file Bridge can play to Bridge once it plays overlay sounds', () => {
    const withSounds: MonitorSplit = { ...split, overlaySounds: true, visualAudio: false };
    const fileSources: Source[] = [audio('file', { assetId: 'local' }), audio('remote', { assetId: 'remote' })];
    expect(channelMonitorsInBrowser(['file'], fileSources, withSounds, assets)).toBe(false);
    expect(channelMonitorsInBrowser(['remote'], fileSources, withSounds, assets)).toBe(true);
    expect(channelMonitorsInBrowser(['file'], fileSources, split, assets)).toBe(true);
  });

  it('keeps file and tab channels in the browser', () => {
    expect(channelMonitorsInBrowser(['file'], sources, split)).toBe(true);
    expect(channelMonitorsInBrowser(['tab', 'file'], sources, split)).toBe(true);
    expect(channelMonitorsInBrowser([], sources, split)).toBe(true);
  });

  it('gives a channel that mixes both kinds to Bridge only', () => {
    expect(channelMonitorsInBrowser(['mic', 'file'], sources, split)).toBe(false);
  });

  it('keeps system audio in the browser until Bridge captures it', () => {
    expect(channelMonitorsInBrowser(['system'], sources, split)).toBe(true);
    expect(channelMonitorsInBrowser(['system'], sources, { ...split, systemAudio: true })).toBe(false);
  });
});
