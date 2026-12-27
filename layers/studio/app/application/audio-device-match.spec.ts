import { describe, expect, it } from 'vitest';

import type { Device } from '../models/bridge/contract.generated';
import { type AudioSource, BROWSER_TAB_AUDIO_DEVICE_ID, type Source } from '../models/source.domain';
import {
  audioMatchKey,
  audioSourceIssue,
  browserAudioLabel,
  browserInputFor,
  browserOutputFor,
  isBridgeAudioId,
  matchBridgeAudio,
  planAudioMatches,
} from './audio-device-match';

const MIC_ID = '{0.0.1.00000000}.{6f1d3c2a-1111-2222-3333-444455556666}';
const MIC_B_ID = '{0.0.1.00000000}.{6f1d3c2a-9999-2222-3333-444455556666}';
const OUT_ID = '{0.0.0.00000000}.{6f1d3c2a-7777-2222-3333-444455556666}';

const device = (id: string, kind: Device['kind'], name: string, isDefault = false): Device => ({
  id,
  kind,
  name,
  isDefault,
});

const devices: Device[] = [
  device(MIC_ID, 'audio_input', 'Microphone (Yeti)', true),
  device(MIC_B_ID, 'audio_input', 'Headset (USB Audio)'),
  device(OUT_ID, 'audio_output', 'Speakers (Realtek)'),
  device('camera-1', 'camera', 'Microphone (Yeti)'),
];

const source = (id: string, deviceId: string, name = 'Mic'): AudioSource => ({
  id,
  type: 'audio',
  name,
  deviceId,
  metadata: {},
});

describe('audio device match', () => {
  it('knows Windows endpoint ids from browser ids', () => {
    expect(isBridgeAudioId(MIC_ID)).toBe(true);
    expect(isBridgeAudioId(OUT_ID)).toBe(true);
    expect(isBridgeAudioId('sim:mikrofony/mikrofon-1.wav')).toBe(true);
    for (const id of ['9f2c'.repeat(16), 'default', 'system', BROWSER_TAB_AUDIO_DEVICE_ID]) {
      expect(isBridgeAudioId(id)).toBe(false);
    }
  });

  it('strips the virtual entry prefix only for default and communications', () => {
    expect(browserAudioLabel('default', 'Domyślne - Microphone (Yeti)')).toBe('Microphone (Yeti)');
    expect(browserAudioLabel('communications', 'Communications - Headset (USB Audio)')).toBe('Headset (USB Audio)');
    expect(browserAudioLabel('abc', 'Line - In')).toBe('Line - In');
    expect(browserAudioLabel('default', 'Default')).toBe('');
  });

  it('matches by name, ignoring case and the USB suffix, within one kind', () => {
    expect(matchBridgeAudio('microphone (yeti) (046d:0825)', 'audio_input', devices)).toMatchObject({
      kind: 'match',
      device: { id: MIC_ID },
    });
    expect(matchBridgeAudio('Speakers (Realtek)', 'audio_input', devices).kind).toBe('none');
    expect(
      matchBridgeAudio('Mic', 'audio_input', [device('a', 'audio_input', 'Mic'), device('b', 'audio_input', 'Mic')]),
    ).toEqual({ kind: 'ambiguous', deviceIds: ['a', 'b'] });
    expect(matchBridgeAudio('', 'audio_input', devices, { preferDefault: true })).toMatchObject({
      kind: 'match',
      device: { id: MIC_ID },
    });
    expect(matchBridgeAudio('', 'audio_input', devices).kind).toBe('none');
  });

  it('plans replacements and skips what must not be matched', () => {
    const sources: Source[] = [
      source('s1', 'browser-1'),
      source('s2', 'browser-2', 'Headset (USB Audio)'),
      source('s3', MIC_ID),
      source('s4', 'system'),
      source('s5', 'browser-3', 'Unknown'),
      source('s6', 'tried'),
      source('s7', 'default'),
    ];
    const plan = planAudioMatches({
      sources,
      devices,
      browserInputs: [{ deviceId: 'browser-1', label: 'Microphone (Yeti)' }],
      tried: new Set([audioMatchKey('s6', 'tried')]),
    });
    expect(plan.replacements).toEqual([
      { sourceId: 's1', fromDeviceId: 'browser-1', deviceId: MIC_ID },
      { sourceId: 's2', fromDeviceId: 'browser-2', deviceId: MIC_B_ID },
      { sourceId: 's7', fromDeviceId: 'default', deviceId: MIC_ID },
    ]);
    expect([...plan.unresolved]).toEqual([['s5', 'none']]);
  });

  it('finds the browser device that mirrors a Bridge one', () => {
    const browserInputs = [
      { deviceId: 'default', label: 'Default - Microphone (Yeti)' },
      { deviceId: 'yeti', label: 'Microphone (Yeti) (046d:0825)' },
    ];
    expect(browserInputFor({ deviceId: MIC_ID, fallbackName: 'Mic', devices, browserInputs })).toBe('yeti');
    expect(browserInputFor({ deviceId: MIC_B_ID, fallbackName: 'Mic', devices, browserInputs })).toBeNull();
    // Without Bridge's list the source name is all there is.
    expect(browserInputFor({ deviceId: MIC_ID, fallbackName: 'Microphone (Yeti)', devices: [], browserInputs })).toBe(
      'yeti',
    );

    const outputs = [{ deviceId: 'spk', label: 'Speakers (Realtek)' }];
    expect(browserOutputFor(OUT_ID, devices, outputs)).toBe('spk');
    expect(browserOutputFor(undefined, devices, outputs)).toBe('');
    expect(browserOutputFor(OUT_ID, [], outputs)).toBe('');
    expect(browserOutputFor(OUT_ID, devices, [])).toBe('');
  });

  it('explains a microphone Studio cannot use', () => {
    const issue = (deviceId: string, extra: Partial<Parameters<typeof audioSourceIssue>[0]> = {}) =>
      audioSourceIssue({
        source: source('s', deviceId),
        devices,
        bridgeListsInputs: true,
        matchIssue: undefined,
        bridgeOnly: false,
        ...extra,
      });
    expect(issue(MIC_ID)).toBeNull();
    expect(issue(MIC_ID, { bridgeOnly: true })).toBe('bridgeOnly');
    expect(issue('{0.0.1.00000000}.{00000000-0000-0000-0000-000000000000}')).toBe('missing');
    expect(issue(MIC_ID, { bridgeListsInputs: false, bridgeOnly: true })).toBe('needsBridge');
    expect(issue('browser', { matchIssue: 'ambiguous' })).toBe('ambiguous');
    expect(issue('browser', { matchIssue: 'none' })).toBe('missing');
    expect(issue('browser', { bridgeListsInputs: false, matchIssue: 'none' })).toBeNull();
    expect(issue('system', { matchIssue: 'none' })).toBeNull();
  });
});
