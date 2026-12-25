import { VirtualCommander } from '@moonbase/commander-protocol/virtual';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { newAction, newFace, newProfile, withFace, withMapping } from '../application/commander-profile-edits';
import { createVirtualTransport } from '../infrastructure/virtual-transport';
import { pictureOf } from '../models/commander-picture.domain';
import { useCommanderStore } from './commander.store';
import { useCommanderPicturesStore } from './commander-pictures.store';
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

  describe('pictures of the keys', () => {
    const place = () => ({
      control: {
        moduleUid: commander.device!.modules.find(({ type }) => type === 'deck')!.uid,
        kind: 'key',
        index: 0,
      } as const,
      page: 0,
    });
    const show = async (text: string) => {
      const picture = await pictureOf('gif', `${text}.gif`, new TextEncoder().encode(text));
      useCommanderPicturesStore().add(picture);
      store.edit((before) => withFace(before, place(), newFace(place(), { kind: 'gif', fileOff: picture.id })));
      return picture;
    };

    it('sends a picture before the profile, once', async () => {
      const { id, length } = await show('first');
      const send = vi.spyOn(commander, 'sendPicture');
      expect(await store.save()).toMatchObject({ ok: true });
      expect(device.files.get(id)).toMatchObject({ name: 'first.gif' });
      expect(device.profiles.get(1)?.faces).toHaveLength(1);
      expect(commander.device?.storage?.files).toEqual([{ id, format: 'gif', name: 'first.gif', length }]);

      rename('Again');
      await store.save();
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('leaves the profile alone when a picture has no place', async () => {
      await show('too big');
      vi.spyOn(commander, 'sendPicture').mockResolvedValue({ ok: false, reason: 'no-space' });
      expect(await store.save()).toEqual({ ok: false, reason: 'no-space' });
      expect(store.status).toEqual({ kind: 'failed', reason: 'no-space' });
      expect(device.profiles.get(1)?.faces).toHaveLength(0);
      expect(store.dirty).toBe(true);
    });

    it('finds and deletes the ones no profile shows', async () => {
      const first = await show('first');
      await store.save();
      const second = await show('second');
      await store.save();
      expect(await store.unusedPictures()).toEqual([first.id]);
      await commander.deletePicture(first.id);
      expect([...device.files.keys()]).toEqual([second.id]);
      expect(commander.device?.storage?.files.map(({ id }) => id)).toEqual([second.id]);
      expect(commander.device?.storage?.freeBytes).toBe(device.freeBytes);
    });
  });

  it('forgets an unchanged profile with the device', async () => {
    await commander.disconnect();
    await vi.waitFor(() => expect(store.draft).toBeNull());
    expect(store.status.kind).toBe('none');
  });
});
