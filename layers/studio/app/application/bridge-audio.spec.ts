import { describe, expect, it } from 'vitest';

import type { Device } from '../models/bridge/contract.generated';
import { bridgeAudioDevices, bridgeAudioPick } from './bridge-audio';

const devices: Device[] = [
  { id: 'out', kind: 'audio_output', name: 'Speakers', isDefault: true },
  { id: 'b', kind: 'audio_input', name: 'B', isDefault: false },
  { id: 'cam', kind: 'camera', name: 'Cam', isDefault: true },
  { id: 'a', kind: 'audio_input', name: 'A', isDefault: true },
];

describe('bridge audio', () => {
  it('lists one kind in Bridge order', () => {
    expect(bridgeAudioDevices(devices, 'audio_input')).toEqual([
      { id: 'b', name: 'B', isDefault: false },
      { id: 'a', name: 'A', isDefault: true },
    ]);
    expect(bridgeAudioDevices(devices, 'audio_output').map((item) => item.id)).toEqual(['out']);
  });

  it('tells an unset, listed and missing pick apart', () => {
    expect(bridgeAudioPick(undefined, devices, 'audio_input')).toBe('unset');
    expect(bridgeAudioPick('a', devices, 'audio_input')).toBe('listed');
    expect(bridgeAudioPick('out', devices, 'audio_input')).toBe('missing');
  });
});
