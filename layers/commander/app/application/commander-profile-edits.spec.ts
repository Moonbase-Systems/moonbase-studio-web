import { LIMITS } from '@moonbase/commander-protocol';
import { describe, expect, it } from 'vitest';

import type { CommanderModule } from '../models/commander-device.domain';
import type { CommanderProfile } from '../models/commander-profile.domain';
import { commanderProject } from '../test-utils/commander-fixtures';
import {
  actionFits,
  findMapping,
  labelFor,
  missingCameras,
  missingMappings,
  newAction,
  newActionFor,
  newFace,
  newProfile,
  suggestedStrips,
  withDeviceNames,
  withFace,
  withFollowingFace,
  withKeyPages,
  withMapping,
  withoutMapping,
  withTarget,
} from './commander-profile-edits';

const empty = newProfile([], 'Test') as CommanderProfile;
const place = (index: number, page = 0) => ({
  control: { moduleUid: 'deck', kind: 'key' as const, index },
  page,
  gesture: 'press' as const,
});
const module = (type: CommanderModule['type'], uid: string, position: number) =>
  ({ type, uid, position }) as CommanderModule;

describe('commander profile edits', () => {
  it('sets, changes and removes one mapping', () => {
    const first = withMapping(empty, place(0), { action: newAction('stream-toggle'), label: 'Live' });
    const second = withMapping(first, place(0), { action: newAction('recording-toggle') });
    expect(second.mappings).toHaveLength(1);
    expect(findMapping(second, place(0))).toMatchObject({ label: 'Live', action: { kind: 'recording-toggle' } });
    expect(withoutMapping(second, place(0)).mappings).toEqual([]);
    expect(empty.mappings).toEqual([]);
  });

  it('puts a value only on a control that has one', () => {
    expect(actionFits('channel-volume', 'move')).toBe(true);
    expect(actionFits('channel-volume', 'press')).toBe(false);
    expect(actionFits('stream-toggle', 'turn')).toBe(false);
  });

  it('sets the brightness from a value, and a fixed one from a button', () => {
    expect((['turn', 'move', 'press', 'hold'] as const).map((gesture) => actionFits('brightness', gesture))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(newActionFor('brightness', 'hold').number).toBe(50);
    expect(newActionFor('brightness', 'turn').number).toBe(0);
    expect(newActionFor('stream-toggle', 'press').number).toBe(0);
  });

  it('leaves the name of the brightness to the device, but keeps a written one', () => {
    let profile = withMapping(empty, place(0), { action: newAction('brightness'), label: 'Jasność' });
    profile = withMapping(profile, place(1), { action: newAction('brightness'), label: 'Lampa' });
    profile = withMapping(profile, place(2), { action: newAction('scene-next'), label: 'Jasność' });
    const named = withDeviceNames(profile);
    expect([0, 1, 2].map((index) => findMapping(named, place(index))?.label)).toEqual(['', 'Lampa', 'Jasność']);
    expect(withDeviceNames(named)).toBe(named);
  });

  it('names a control after its new action, and keeps a written label with the same one', () => {
    const nameOf = ({ kind, targetId }: ReturnType<typeof newAction>) => (kind === 'brightness' ? '' : kind + targetId);
    const written = { action: newAction('scene-to-program', 'left'), label: 'Poprzednia' };
    expect(labelFor(written, newAction('scene-to-program', 'right'), nameOf)).toBe('Poprzednia');
    expect(labelFor(written, newAction('stream-toggle'), nameOf)).toBe('stream-toggle');
    expect(labelFor(written, newAction('brightness'), nameOf)).toBe('');

    const named = { ...written, label: 'scene-to-programleft' };
    expect(labelFor(named, newAction('scene-to-program', 'right'), nameOf)).toBe('scene-to-programright');
    expect(labelFor(null, newAction('scene-next'), nameOf)).toBe('scene-next');
  });

  it('removes a page with everything on it', () => {
    const two = withMapping({ ...empty, keyPages: 2 }, place(0, 1), { action: newAction('scene-next') });
    expect(withKeyPages(two, 1)).toMatchObject({ keyPages: 1, mappings: [] });
  });

  it('gives a gone target a new one everywhere', () => {
    let profile = withMapping(empty, place(0), { action: newAction('scene-to-program', 'gone') });
    profile = withMapping(profile, place(1), { action: newAction('scene-to-preview', 'gone') });
    const [missing] = missingMappings(profile, commanderProject());
    expect(missing).toBeDefined();
    const fixed = withTarget(profile, missing!.action, 'left');
    expect(missingMappings(fixed, commanderProject())).toEqual([]);
  });

  it('keeps the picture of a camera key with the camera it switches to', () => {
    const project = commanderProject();
    const camera = project.sources.find(({ type }) => type === 'camera')!;
    const other = { ...camera, id: 'other' as typeof camera.id };
    const withBoth = { ...project, sources: [...project.sources, other] };
    const shows = (profile: CommanderProfile, sourceId: string) =>
      withFace(profile, place(0), newFace(place(0), { kind: 'camera', sourceId, refreshMs: 1000 }));
    const switches = (profile: CommanderProfile, targetId: string) =>
      withMapping(profile, place(0), { action: newAction('camera-to-program', targetId) });

    // Gone from the project: one choice repairs the action and the picture.
    const gone = shows(switches(empty, 'gone'), 'gone');
    expect(missingCameras(gone, withBoth)).toHaveLength(1);
    const fixed = withTarget(gone, newAction('camera-to-program', 'gone'), camera.id);
    expect(missingCameras(fixed, withBoth)).toEqual([]);
    expect(missingMappings(fixed, withBoth)).toEqual([]);

    // Another camera for the action: the picture follows, unless it showed something else.
    const follow = (before: CommanderProfile) =>
      withFollowingFace(before, switches(before, other.id), place(0)).faces[0]?.sourceId;
    expect(follow(fixed)).toBe(other.id);
    expect(follow(shows(fixed, 'third'))).toBe('third');
  });

  it('spreads the channels over the strips and leaves what is set', () => {
    const modules = [
      module('strip-channel', 'second', 3),
      module('strip-channel', 'first', 2),
      module('strip-master', 'master', 1),
    ];
    const fader = (moduleUid: string) => ({
      control: { moduleUid, kind: 'fader' as const, index: 0 },
      page: 0,
      gesture: 'move' as const,
    });
    const project = commanderProject();
    const all = suggestedStrips(empty, modules, project);
    expect(findMapping(all, fader('first'))?.action).toMatchObject({ kind: 'channel-volume', targetId: 'mic' });
    expect(findMapping(all, fader('second'))?.action.targetId).toBe('music');
    expect(findMapping(all, fader('master'))?.action.kind).toBe('master-volume');

    const mine = withMapping(empty, fader('first'), { action: newAction('channel-volume', 'music') });
    const rest = suggestedStrips(mine, modules, project);
    expect(findMapping(rest, fader('first'))?.action.targetId).toBe('music');
    expect(findMapping(rest, fader('second'))?.action.targetId).toBe('mic');
  });

  it('takes the first free place of the device', () => {
    expect(newProfile([{ id: 1 }, { id: 3 }], 'New')?.id).toBe(2);
    expect(
      newProfile(
        Array.from({ length: LIMITS.profiles }, (_, index) => ({ id: index + 1 })),
        'New',
      ),
    ).toBeNull();
  });
});
