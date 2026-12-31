import { LockKind } from '@moonbase/commander-protocol';
import { VirtualCommander } from '@moonbase/commander-protocol/virtual';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMemoryKeyring } from '../infrastructure/memory-keyring';
import { createVirtualFirmware } from '../infrastructure/virtual-firmware';
import { createVirtualTransport } from '../infrastructure/virtual-transport';
import { useCommanderStore } from './commander.store';
import { useCommanderAccessStore } from './commander-access.store';
import { useCommanderRepairStore } from './commander-repair.store';
import { useCommanderUpdateStore } from './commander-update.store';

const owner = { claim: () => Promise.resolve(true), release: () => undefined };

describe('commander repair store', () => {
  let device: VirtualCommander;
  let commander: ReturnType<typeof useCommanderStore>;
  let update: ReturnType<typeof useCommanderUpdateStore>;
  let repair: ReturnType<typeof useCommanderRepairStore>;

  beforeEach(async () => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
    device = new VirtualCommander();
    commander = useCommanderStore();
    useCommanderAccessStore().keepIn(createMemoryKeyring());
    update = useCommanderUpdateStore();
    repair = useCommanderRepairStore();
    await commander.connect(createVirtualTransport(device), owner);
    await vi.waitFor(() => expect(repair.core).not.toBeNull());
  });
  afterEach(async () => {
    await commander.disconnect();
    vi.useRealTimers();
  });

  it('needs a program for the core, and a device that takes changes', () => {
    expect(repair.canStart).toBe(false);
    update.choose(createVirtualFirmware(update.modules));
    expect(repair.canStart).toBe(true);
    device.demo.shopMode = true;
    device.demo.report();
    return vi.waitFor(() => expect(repair.canStart).toBe(false));
  });

  it('writes only the core, and then takes everything back to the factory state', async () => {
    update.choose(createVirtualFirmware(update.modules));
    const reset = vi.spyOn(commander, 'factoryReset');
    void repair.start();
    expect(repair.phase).toBe('program');
    expect(update.steps.map(({ type }) => type)).toEqual(['core']);
    expect(reset).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(repair.phase).toBe('done'), { timeout: 120_000, interval: 500 });
    expect(reset).toHaveBeenCalledWith({ settings: true, profiles: true, pairings: true });
  });

  it('wants the lock off first, also an open one: the restart would close it', async () => {
    update.choose(createVirtualFirmware(update.modules));
    device.setLock(LockKind.PIN);
    await vi.waitFor(() => expect(repair.barred).toBe(true));
    expect(repair.canStart).toBe(false);
    device.setLock(LockKind.UNSPECIFIED);
    await vi.waitFor(() => expect(repair.canStart).toBe(true));
  });

  it('starts after the recovery code has taken an open lock off', async () => {
    const access = useCommanderAccessStore();
    update.choose(createVirtualFirmware(update.modules));
    device.unlock.recoveryCode = '40719925';
    device.setLock(LockKind.PIN);
    await vi.waitFor(() => expect(repair.barred).toBe(true));
    expect(access.lock?.locked).toBe(false);
    expect(await access.open('4071-9925')).toEqual({ ok: true });
    await vi.waitFor(() => expect(repair.canStart).toBe(true));
  });

  it('a paired Studio erases the settings after the restart has closed the lock', async () => {
    const access = useCommanderAccessStore();
    expect((await access.pair('Test')).ok).toBe(true);
    device.setLock(LockKind.PIN);
    await vi.waitFor(() => expect(access.lock?.trusted).toBe(true));
    update.choose(createVirtualFirmware(update.modules));
    expect(repair.canStart).toBe(true);
    void repair.start();
    await vi.waitFor(() => expect(repair.phase).toBe('done'), { timeout: 120_000, interval: 500 });
  });

  it('erases nothing when the program is not taken', async () => {
    update.choose(createVirtualFirmware(update.modules));
    vi.spyOn(commander, 'sendFirmware').mockResolvedValue({ ok: false, reason: 'bad-signature' });
    const reset = vi.spyOn(commander, 'factoryReset');
    await repair.start();
    expect(repair.phase).toBe('failed');
    expect(repair.failure).toEqual({ at: 'program', reason: 'bad-signature' });
    expect(reset).not.toHaveBeenCalled();
  });

  it('offers no update on the device for the file of a repair', async () => {
    const offer = vi.spyOn(commander, 'offerFirmware');
    repair.show();
    update.choose(createVirtualFirmware(update.modules));
    await vi.advanceTimersByTimeAsync(1000);
    expect(offer).not.toHaveBeenCalled();
  });
});
