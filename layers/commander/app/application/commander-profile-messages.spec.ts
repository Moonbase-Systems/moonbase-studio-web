import { create, toBinary } from '@bufbuild/protobuf';
import type { ActionKind } from '@moonbase/commander-protocol';
import { ControlKind, Gesture, ProfileSchema } from '@moonbase/commander-protocol';
import { describe, expect, it } from 'vitest';

import type { CommanderProfile } from '../models/commander-profile.domain';
import { decodeProfile, encodeProfile, UnreadableProfileError } from './commander-profile-messages';

const control = { moduleUid: '0011223344556677', kind: 'key', index: 3 } as const;

const profile: CommanderProfile = {
  id: 3,
  name: 'Studio',
  revision: 7,
  color: 0x4f8cff,
  keyPages: 2,
  mappings: [
    {
      control,
      page: 1,
      gesture: 'press',
      action: { kind: 'camera-to-program', targetId: 'source-1', number: 0, parameter: '' },
      label: 'Kamera',
      color: 0xffffff,
      holdMs: 0,
      range: null,
    },
    {
      control: { ...control, kind: 'encoder' },
      page: 0,
      gesture: 'turn',
      action: { kind: 'effect-parameter', targetId: 'effect-1', number: 0, parameter: 'gainDb' },
      label: '',
      color: 0,
      holdMs: 0,
      range: { min: -1200, max: 1200, step: 50, curve: 'linear' },
    },
  ],
  faces: [
    {
      control,
      page: 1,
      kind: 'camera',
      label: 'Kamera',
      fileOff: '',
      fileOn: 'aabbccddeeff0011',
      playback: 'on-press',
      sourceId: 'source-1',
      refreshMs: 1000,
      color: 0,
    },
  ],
  layout: 'custom',
  widgets: [{ kind: 'levels', column: 0, row: 1, columns: 4, rows: 2 }],
};

describe('commander profile messages', () => {
  it('keeps every part of a profile on the way to the device and back', () => {
    expect(decodeProfile(encodeProfile(profile))).toEqual(profile);
  });

  it('cuts texts between two letters, to the bytes the device holds', () => {
    const { name } = decodeProfile(encodeProfile({ ...profile, name: 'ż'.repeat(20) }));
    expect(name).toBe('ż'.repeat(16));
  });

  it('refuses a profile with an action of a newer device, because the next write would lose it', () => {
    const newer = create(ProfileSchema, {
      id: 1,
      mappings: [
        {
          control: { moduleUid: new Uint8Array(8), kind: ControlKind.KEY, index: 0 },
          gesture: Gesture.PRESS,
          action: { kind: 999 as ActionKind },
        },
      ],
    });
    expect(() => decodeProfile(toBinary(ProfileSchema, newer))).toThrow(UnreadableProfileError);
  });
});
