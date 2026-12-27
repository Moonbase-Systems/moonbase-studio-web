import { describe, expect, it } from 'vitest';

import type { CommanderModule } from '../models/commander-device.domain';
import { pictureOf } from '../models/commander-picture.domain';
import type { CommanderProfile } from '../models/commander-profile.domain';
import { newAction, newFace, newProfile, withFace, withMapping } from './commander-profile-edits';
import { packProfile, profileFileName, unpackProfile } from './commander-profile-file';

const module = (uid: string, type: CommanderModule['type'], position: number): CommanderModule => ({
  uid: uid.padStart(16, '0'),
  type,
  state: 'ready',
  fault: null,
  edge: type === 'core' ? null : 'right',
  position,
  bay: null,
  firmware: '0.2.0',
  keys: 9,
  encoders: 2,
  board: 1,
  faders: 1,
});

const key = (moduleUid: string, index: number) => ({ moduleUid, kind: 'key' as const, index });
const [deck, near, far] = [module('d1', 'deck', 1), module('a1', 'strip-channel', 2), module('a2', 'strip-channel', 3)];

const made = async () => {
  const picture = await pictureOf(
    'gif',
    'logo.gif',
    new Uint8Array(70_000).map((_, i) => i * 7),
  );
  let profile = newProfile([], 'Koncert') as CommanderProfile;
  profile = withMapping(
    profile,
    { control: key(deck.uid, 0), page: 0, gesture: 'press' },
    { action: newAction('stream-toggle') },
  );
  for (const [strip, channel] of [
    [near, 'mic'],
    [far, 'music'],
  ] as const) {
    const control = { moduleUid: strip.uid, kind: 'fader' as const, index: 0 };
    profile = withMapping(
      profile,
      { control, page: 0, gesture: 'move' },
      { action: newAction('channel-volume', channel) },
    );
  }
  const place = { control: key(deck.uid, 0), page: 0 };
  profile = withFace(profile, place, newFace(place, { kind: 'gif', fileOff: picture.id }));
  return { profile, picture };
};

describe('commander profile file', () => {
  it('comes back the same on the same set, with its pictures', async () => {
    const { profile, picture } = await made();
    const modules = [far, deck, near];
    const back = await unpackProfile(packProfile(profile, modules, [picture]), modules);
    expect(back).toEqual({ profile, pictures: [picture], leftOut: 0 });
  });

  it('finds the modules of another set by kind and order, and counts what has no place', async () => {
    const { profile, picture } = await made();
    const text = packProfile(profile, [deck, near, far], [picture]);
    const [otherDeck, onlyStrip] = [module('e1', 'deck', 2), module('b1', 'strip-channel', 1)];

    const back = await unpackProfile(text, [otherDeck, onlyStrip]);
    expect(back?.leftOut).toBe(1);
    expect(back?.profile.faces[0]?.control.moduleUid).toBe(otherDeck.uid);
    expect(back?.profile.mappings.map(({ control, action }) => [control.moduleUid, action.targetId])).toEqual([
      [otherDeck.uid, ''],
      [onlyStrip.uid, 'mic'],
    ]);
  });

  it('refuses what is not a profile', async () => {
    const { profile } = await made();
    const good = JSON.parse(packProfile(profile, [deck], [])) as Record<string, unknown>;
    for (const text of [
      '',
      '{}',
      'GIF89a',
      JSON.stringify({ ...good, version: 2 }),
      JSON.stringify({ ...good, profile: btoa('not a profile') }),
      JSON.stringify({ ...good, pictures: [{ format: 'png', name: 'x', content: '' }] }),
    ]) {
      expect(await unpackProfile(text, [deck])).toBeNull();
    }
  });

  it('gives the file a safe name', () => {
    expect(profileFileName('Koncert: żywo / 2')).toBe('Koncert żywo 2.commander.json');
    expect(profileFileName('///')).toBe('profile.commander.json');
  });
});
