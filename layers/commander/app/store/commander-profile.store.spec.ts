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
    await vi.waitFor(() => expect(store.status.kind).toBe('ready'));
  });

  const rename = (name: string) => store.edit((before) => ({ ...before, name }));

  it('opens the active profile', () => {
    expect(store.draft).toMatchObject({ id: 1, name: 'Fabryczny', revision: 1 });
    expect(store.dirty).toBe(false);
  });

  it('leaves the device and the live profile alone until the save', async () => {
    rename('Two');
    expect(store.dirty).toBe(true);
    expect(store.saved?.name).toBe('Fabryczny');
    expect(device.profiles.get(1)?.name).toBe('Fabryczny');

    await store.save();
    expect(device.profiles.get(1)?.name).toBe('Two');
    expect(store.saved?.name).toBe('Two');
    expect(store.dirty).toBe(false);
    expect(store.saved?.revision).toBe(device.profiles.get(1)?.revision);

    rename('Three');
    await store.save();
    expect(device.profiles.get(1)?.name).toBe('Three');
  });

  it('takes steps back and forth, and drops the draft', () => {
    rename('One');
    rename('Two');
    store.undo();
    expect(store.draft?.name).toBe('One');
    store.redo();
    expect(store.draft?.name).toBe('Two');
    store.undo();
    store.undo();
    expect(store.dirty).toBe(false);
    rename('Three');
    expect(store.canRedo).toBe(false);
    store.discard();
    expect(store.draft?.name).toBe('Fabryczny');
    expect(store.canUndo).toBe(false);
  });

  it('keeps a change made during the write', async () => {
    rename('One');
    const first = store.save();
    rename('Two');
    await first;
    expect(store.saved?.name).toBe('One');
    expect(store.dirty).toBe(true);
    await store.save();
    expect(device.profiles.get(1)?.name).toBe('Two');
  });

  /** Another program changed the profile on the device. */
  const conflict = async () => {
    const onDevice = device.profiles.get(1)!;
    onDevice.revision += 1;
    onDevice.name = 'From the device';
    rename('From here');
    await store.save();
    expect(store.status.kind).toBe('conflict');
  };

  it('does not write over another version of the device', async () => {
    await conflict();
    expect(device.profiles.get(1)?.name).toBe('From the device');
    expect(store.draft?.name).toBe('From here');
  });

  it('keeps the draft over a lost cable', async () => {
    rename('One');
    await commander.disconnect();
    await vi.waitFor(() => expect(store.saved).toBeNull());
    expect(store.draft?.name).toBe('One');

    await commander.connect(createVirtualTransport(device), owner);
    await vi.waitFor(() => expect(store.status.kind).toBe('ready'));
    expect(store.draft?.name).toBe('One');
    expect(store.dirty).toBe(true);
    await store.save();
    expect(device.profiles.get(1)?.name).toBe('One');
  });

  it('asks when the profile changed during the lost cable', async () => {
    rename('One');
    await commander.disconnect();
    await vi.waitFor(() => expect(store.saved).toBeNull());
    device.profiles.get(1)!.revision += 1;
    await commander.connect(createVirtualTransport(device), owner);
    await vi.waitFor(() => expect(store.status.kind).toBe('conflict'));

    await store.resolveConflict('draft');
    expect(device.profiles.get(1)?.name).toBe('One');
    expect(store.status.kind).toBe('ready');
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
    await vi.waitFor(() => expect(store.draft?.name).toBe('Podcast'));
    expect(store.draft?.mappings).toHaveLength(1);
    expect(device.activeProfile).toBe(2);
  });

  it('forgets an unchanged profile with the device', async () => {
    await commander.disconnect();
    await vi.waitFor(() => expect(store.draft).toBeNull());
    expect(store.status.kind).toBe('none');
  });
});
