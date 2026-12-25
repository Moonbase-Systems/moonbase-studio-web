import { VirtualCommander } from '@moonbase/commander-protocol/virtual';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { newAction, newProfile, withMapping } from '../application/commander-profile-edits';
import { createVirtualTransport } from '../infrastructure/virtual-transport';
import { useCommanderStore } from './commander.store';
import { useCommanderProfileStore } from './commander-profile.store';

const owner = { claim: () => Promise.resolve(true), release: () => {} };

describe('commander profile store', () => {
  let device: VirtualCommander;
  let commander: ReturnType<typeof useCommanderStore>;
  let store: ReturnType<typeof useCommanderProfileStore>;

  beforeEach(async () => {
    setActivePinia(createPinia());
    device = new VirtualCommander();
    commander = useCommanderStore();
    store = useCommanderProfileStore();
    await commander.connect(createVirtualTransport(device), owner);
    await vi.waitFor(() => expect(store.status.kind).toBe('saved'));
  });

  const rename = (name: string) => store.edit((before) => ({ ...before, name }));

  it('opens the active profile', () => {
    expect(store.profile).toMatchObject({ id: 1, name: 'Fabryczny', revision: 1 });
  });

  it('writes the changes and follows the revision of the device', async () => {
    rename('One');
    rename('Two');
    expect(store.dirty).toBe(true);
    await store.save();
    expect(device.profiles.get(1)?.name).toBe('Two');
    expect(store.status.kind).toBe('saved');
    expect(store.profile?.revision).toBe(device.profiles.get(1)?.revision);

    rename('Three');
    await store.save();
    expect(device.profiles.get(1)?.name).toBe('Three');
  });

  it('keeps a change made during the write', async () => {
    rename('One');
    const first = store.save();
    rename('Two');
    await first;
    await store.save();
    expect(device.profiles.get(1)?.name).toBe('Two');
    expect(store.dirty).toBe(false);
  });

  it('asks which version to keep when the device has another one', async () => {
    const conflict = async () => {
      const onDevice = device.profiles.get(1);
      if (onDevice) {
        onDevice.revision += 1;
        onDevice.name = 'From the device';
      }
      rename('From here');
      await store.save();
      await vi.waitFor(() => expect(store.status.kind).toBe('conflict'));
    };
    await conflict();
    expect(device.profiles.get(1)?.name).toBe('From the device');
  });

  it('makes a new profile active and opens it', async () => {
    const next = newProfile(commander.device?.profiles ?? [], 'Podcast');
    expect(next?.id).toBe(2);
    await store.create(
      withMapping(
        next!,
        { control: { moduleUid: commander.device?.uid ?? '', kind: 'key', index: 0 }, page: 0, gesture: 'press' },
        { action: newAction('stream-toggle') },
      ),
    );
    await vi.waitFor(() => expect(store.profile?.name).toBe('Podcast'));
    expect(store.profile?.mappings).toHaveLength(1);
    expect(device.activeProfile).toBe(2);
  });

  it('forgets the profile with the device', async () => {
    await commander.disconnect();
    await vi.waitFor(() => expect(store.profile).toBeNull());
    expect(store.status.kind).toBe('none');
  });
});
