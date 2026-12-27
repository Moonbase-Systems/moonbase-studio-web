import { describe, expect, it } from 'vitest';

import type { CommanderDevice } from '../models/commander-device.domain';
import { newFace, newProfile, withFace } from './commander-profile-edits';
import { stillsDue, wantedStills } from './commander-stills';

const device = (keyPages: CommanderDevice['keyPages']) =>
  ({ modules: [{ uid: 'deck', type: 'deck' }], keyPages }) as unknown as CommanderDevice;
const key = (index: number, moduleUid = 'deck') => ({ moduleUid, kind: 'key' as const, index });
const profile = [
  { control: key(0), page: 0, sourceId: 'a', refreshMs: 2000 },
  { control: key(1), page: 0, sourceId: 'a', refreshMs: 500 },
  { control: key(2), page: 0, sourceId: 'b', refreshMs: 0 },
  { control: key(0), page: 1, sourceId: 'c', refreshMs: 1000 },
  { control: key(0, 'gone'), page: 0, sourceId: 'd', refreshMs: 1000 },
].reduce(
  (before, { control, page, ...rest }) =>
    withFace(before, { control, page }, newFace({ control, page }, { kind: 'camera', ...rest })),
  newProfile([], 'Test')!,
);

describe('camera stills', () => {
  it('asks only for the keys that can be seen, as often as the fastest of them', () => {
    expect([...wantedStills(device({}), profile)]).toEqual([
      ['a', 500],
      ['b', 1000],
    ]);
    expect([...wantedStills(device({ deck: { page: 1, visible: true } }), profile).keys()]).toEqual(['c']);
    expect(wantedStills(device({ deck: { page: 0, visible: false } }), profile).size).toBe(0);
    expect(wantedStills(null, profile).size).toBe(0);
  });

  it('takes the source that waits longest first', () => {
    const wanted = new Map([
      ['a', 500],
      ['b', 1000],
      ['new', 1000],
    ]);
    const askedAt = new Map([
      ['a', 9400],
      ['b', 8000],
    ]);
    expect(stillsDue(wanted, askedAt, 10_000)).toEqual(['new', 'b', 'a']);
    expect(stillsDue(wanted, askedAt, 9450)).toEqual(['new', 'b']);
  });
});
