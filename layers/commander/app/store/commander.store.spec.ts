import { VirtualCommander } from '@moonbase/commander-protocol/virtual';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createVirtualTransport } from '../infrastructure/virtual-transport';
import type { CommanderOwnership } from '../ports/commander-ownership';
import { CommanderTransportError } from '../ports/commander-transport';
import { useCommanderStore } from './commander.store';

const owner = (mine = true) => {
  let taken: () => void = () => {};
  const ownership: CommanderOwnership = {
    claim: vi.fn(async ({ onTaken }) => {
      taken = onTaken;
      return mine;
    }),
    release: vi.fn(),
  };
  return { ownership, take: () => taken() };
};

describe('commander store', () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('holds the device of a connected Commander', async () => {
    const store = useCommanderStore();
    const { ownership } = owner();
    await store.connect(createVirtualTransport(new VirtualCommander()), ownership);
    await vi.waitFor(() => expect(store.device?.modules).toHaveLength(9));
    await store.disconnect();
    expect(store.status).toBe('idle');
    expect(store.device).toBeNull();
    expect(ownership.release).toHaveBeenCalled();
  });

  it('shows what a demo does with the controls only while it plays', async () => {
    const store = useCommanderStore();
    await store.connect(createVirtualTransport(new VirtualCommander()), owner().ownership);
    await vi.waitFor(() => expect(store.device?.demo).toMatchObject({ content: null }));
    expect(store.demoShown).toBeNull();
    await store.startDemo({ content: 'show', sound: false, shopMode: false });
    await vi.waitFor(() => expect(store.demoShown?.size).toBe(5));
    expect(store.shown.size).toBe(0);
    await store.stopDemo();
    await vi.waitFor(() => expect(store.demoShown).toBeNull());
    await store.disconnect();
  });

  it('does not open the port while another tab holds the Commander', async () => {
    const store = useCommanderStore();
    const transport = { open: vi.fn() };
    await store.connect(transport, owner(false).ownership);
    expect(store.otherTab).toBe('busy');
    expect(transport.open).not.toHaveBeenCalled();
  });

  it('lets go when another tab takes over', async () => {
    const store = useCommanderStore();
    const { ownership, take } = owner();
    await store.connect(createVirtualTransport(new VirtualCommander()), ownership);
    await vi.waitFor(() => expect(store.isConnected).toBe(true));
    take();
    expect(store.otherTab).toBe('taken');
    expect(store.isConnected).toBe(false);
  });

  it('frees the Commander for other tabs when the port did not open', async () => {
    const store = useCommanderStore();
    const { ownership } = owner();
    await store.connect({ open: () => Promise.reject(new CommanderTransportError('cancelled')) }, ownership);
    expect(store.state).toEqual({ status: 'failed', reason: 'cancelled' });
    expect(ownership.release).toHaveBeenCalled();
  });
});
