import { LIMITS } from '@moonbase/commander-protocol';
import { describe, expect, it } from 'vitest';

import type { CommanderModule } from '../models/commander-device.domain';
import type { CommanderProfile } from '../models/commander-profile.domain';
import { commanderProject } from '../test-utils/commander-fixtures';
import {
  actionFits,
  findMapping,
  missingMappings,
  newAction,
  newProfile,
  suggestedStrips,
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
