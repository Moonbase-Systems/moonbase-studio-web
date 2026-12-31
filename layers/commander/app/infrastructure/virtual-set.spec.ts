import { Language, textBytes } from '@moonbase/commander-protocol';
import { VirtualCommander } from '@moonbase/commander-protocol/virtual';
import { describe, expect, it } from 'vitest';

import { speakEnglish } from './virtual-set';

describe('virtual set in English', () => {
  it('has an English language, profile and key labels', () => {
    const device = new VirtualCommander();
    speakEnglish(device);
    expect(device.settings.language).toBe(Language.ENGLISH);
    const [profile] = device.profiles.values();
    expect(profile?.name).toBe('Factory');
    expect(profile?.mappings.map(({ label }) => label)).toEqual([
      'Previous',
      'Next',
      'To Program',
      'Auto',
      'Recording',
      'Stream',
      'Mute',
      'Power',
    ]);
    expect(profile?.mappings.every(({ label }) => textBytes(label) <= 24)).toBe(true);
  });
});
