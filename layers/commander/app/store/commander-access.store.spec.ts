import { DemoContent, LockKind, ModuleType, serviceMessage } from '@moonbase/commander-protocol';
import { VirtualCommander, virtualModule } from '@moonbase/commander-protocol/virtual';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { uidBytes } from '../application/commander-profile-messages';
import { createMemoryKeyring } from '../infrastructure/memory-keyring';
import { createVirtualTransport } from '../infrastructure/virtual-transport';
import type { CommanderOwnership } from '../ports/commander-ownership';
import { useCommanderStore } from './commander.store';
import { useCommanderAccessStore } from './commander-access.store';

const owner: CommanderOwnership = { claim: () => Promise.resolve(true), release: () => undefined };

describe('commander access store', () => {
  let device: VirtualCommander;
  let commander: ReturnType<typeof useCommanderStore>;
  let access: ReturnType<typeof useCommanderAccessStore>;
  let keyring: ReturnType<typeof createMemoryKeyring>;

  const connect = async () => {
    await commander.connect(createVirtualTransport(device), owner);
    await vi.waitFor(() => expect(access.pairings).not.toBeNull());
  };
  const reconnect = async () => {
    await commander.disconnect();
    await connect();
  };

  beforeEach(async () => {
    setActivePinia(createPinia());
    device = new VirtualCommander();
    commander = useCommanderStore();
    access = useCommanderAccessStore();
    keyring = createMemoryKeyring();
    access.keepIn(keyring);
    await connect();
  });
  afterEach(() => commander.disconnect());

  it('pairs over the cable and is still paired after a new connection', async () => {
    expect(access.paired).toBe(false);
    expect(await access.pair('Studio')).toEqual({ ok: true });
    expect(access.paired).toBe(true);
    await reconnect();
    await vi.waitFor(() => expect(access.paired).toBe(true));
    expect(access.others).toEqual([]);
  });

  it('keeps a key that cannot be read out', async () => {
    await access.pair('Studio');
    const kept = await keyring.read(commander.device!.uid);
    expect(kept?.key.extractable).toBe(false);
  });

  it('leaves one entry on the device after pairing again', async () => {
    await access.pair('Studio');
    const first = access.ownId;
    await access.pair('Studio');
    await vi.waitFor(() => expect(access.pairings).toHaveLength(1));
    expect(access.ownId).not.toBe(first);
    expect(access.paired).toBe(true);
  });

  it('takes the pairing back when the browser cannot keep the key', async () => {
    access.keepIn({ ...keyring, write: () => Promise.reject(new Error('full')) });
    expect(await access.pair('Studio')).toEqual({ ok: false, reason: 'not-kept' });
    await vi.waitFor(() => expect(device.pairings.size).toBe(0));
  });

  it('waits for the code of the device before it pairs', async () => {
    device.setLock(LockKind.PIN);
    const answer = access.pair('Studio');
    await vi.waitFor(() => expect(access.asked).toBe(true));
    device.answerCode(true);
    expect(await answer).toEqual({ ok: true });
    expect(access.asked).toBe(false);
  });

  it('asks for the code once when it pairs again, and removes the pairing before', async () => {
    await access.pair('Studio');
    const first = access.ownId;
    device.setLock(LockKind.PIN);
    await keyring.remove(commander.device!.uid);
    await reconnect();
    const other = access.pair('Studio');
    await vi.waitFor(() => expect(access.asked).toBe(true));
    device.answerCode(true);
    expect(await other).toEqual({ ok: true });
    expect(access.ownId).not.toBe(first);
    expect(await access.unpair(first!)).toBeNull();
    expect(commander.codeAsked).toBe(false);
  });

  it('takes the pairing back without a second code when the browser cannot keep the key', async () => {
    device.setLock(LockKind.PIN);
    access.keepIn({ ...keyring, write: () => Promise.reject(new Error('full')) });
    const answer = access.pair('Studio');
    await vi.waitFor(() => expect(access.asked).toBe(true));
    device.answerCode(true);
    expect(await answer).toEqual({ ok: false, reason: 'not-kept' });
    expect(device.pairings.size).toBe(0);
  });

  it('waits for the code before a Studio without a pairing removes another one', async () => {
    await access.pair('Studio');
    const id = access.ownId!;
    await keyring.remove(commander.device!.uid);
    device.setLock(LockKind.PIN);
    await reconnect();
    const removed = access.unpair(id);
    await vi.waitFor(() => expect(commander.codeAsked).toBe(true));
    expect(device.pairings.size).toBe(1);
    device.answerCode(true);
    expect(await removed).toBeNull();
    expect(device.pairings.size).toBe(0);
    expect(commander.codeAsked).toBe(false);
  });

  it('tells that the question was left', async () => {
    device.setLock(LockKind.PIN);
    const answer = access.pair('Studio');
    await vi.waitFor(() => expect(access.asked).toBe(true));
    device.answerCode(false);
    expect(await answer).toEqual({ ok: false, reason: 'rejected' });
    expect(access.pairing).toBe(false);
  });

  it('works with a locked device after it has proved its pairing, and leaves the lock', async () => {
    await access.pair('Studio');
    device.setLock(LockKind.PIN, 5, true);
    await vi.waitFor(() => expect(access.lock?.trusted).toBe(true));
    expect(access.lock?.locked).toBe(true);
    expect(access.closed).toBe(false);
    await reconnect();
    await vi.waitFor(() => expect(access.lock?.trusted).toBe(true));
  });

  it('stays closed out of a locked device without a pairing', async () => {
    device.setLock(LockKind.PATTERN, 5, true);
    await vi.waitFor(() => expect(access.closed).toBe(true));
    expect(access.lock).toEqual({ kind: 'pattern', locked: true, minutes: 5, trusted: false });
  });

  it('takes the lock off with the pairing', async () => {
    await access.pair('Studio');
    device.setLock(LockKind.PIN);
    await vi.waitFor(() => expect(access.lock?.kind).toBe('pin'));
    expect(await access.open()).toEqual({ ok: true });
    await vi.waitFor(() => expect(access.lock?.kind).toBeNull());
  });

  it('takes the lock off with the recovery code, written with a dash', async () => {
    device.unlock.recoveryCode = '40719925';
    device.setLock(LockKind.PIN, 5, true);
    await vi.waitFor(() => expect(access.closed).toBe(true));
    expect(await access.open('1111-1111')).toEqual({ ok: false, reason: 'wrong' });
    expect(await access.open('4071')).toEqual({ ok: false, reason: 'wrong' });
    expect(await access.open('4071-9925')).toEqual({ ok: true });
    await vi.waitFor(() => expect(access.closed).toBe(false));
  });

  it('tells how long the device takes no code', async () => {
    device.unlock.recoveryCode = '40719925';
    device.setLock(LockKind.PIN);
    for (let tries = 0; tries < 5; tries += 1) {
      await access.open('1111-1111');
    }
    expect(await access.open('4071-9925')).toMatchObject({ ok: false, reason: 'paused', seconds: 30 });
  });

  it('ends the shop mode with the pairing', async () => {
    await access.pair('Studio');
    device.demo.shopCodeSet = true;
    device.demo.start(DemoContent.SHOW, false, true);
    await vi.waitFor(() => expect(access.closed).toBe(true));
    expect(await access.pair('Studio')).toEqual({ ok: false, reason: 'locked' });
    expect(await access.open()).toEqual({ ok: true });
    await vi.waitFor(() => expect(access.shopMode).toBe(false));
  });

  it('forgets a pairing that the device does not know', async () => {
    await access.pair('Studio');
    device.pairings.clear();
    device.setLock(LockKind.PIN);
    await vi.waitFor(() => expect(access.ownId).toBeNull());
    expect(await keyring.read(commander.device!.uid)).toBeNull();
  });

  it('removes its own pairing with the key', async () => {
    await access.pair('Studio');
    expect(await access.unpair(access.ownId!)).toBeNull();
    expect(access.paired).toBe(false);
    expect(await keyring.read(commander.device!.uid)).toBeNull();
  });

  it('changes the time of a lock only when paired, and closes it at once', async () => {
    device.setLock(LockKind.PIN, 5);
    await vi.waitFor(() => expect(access.lock?.kind).toBe('pin'));
    expect(await commander.changeLock({ minutes: 15 })).toEqual({ ok: false, reason: 'not-allowed' });
    // With a lock set the pairing would ask for its code on the device.
    device.setLock(LockKind.UNSPECIFIED);
    await access.pair('Studio');
    device.setLock(LockKind.PIN, 5);
    await vi.waitFor(() => expect(access.lock?.trusted).toBe(true));
    expect(await commander.changeLock({ minutes: 15 })).toMatchObject({ ok: true });
    await vi.waitFor(() => expect(access.lock?.minutes).toBe(15));
    expect(await commander.changeLock({ now: true })).toMatchObject({ ok: true });
    await vi.waitFor(() => expect(access.lock?.locked).toBe(true));
    expect(access.closed).toBe(false);
  });

  it('forgets its key only when the device is reset with the pairings', async () => {
    await access.pair('Studio');
    const uid = commander.device!.uid;
    await commander.changeSettings({ brightnessPercent: 12 });
    expect(await access.reset({ settings: true, profiles: false, pairings: false })).toMatchObject({ ok: true });
    await vi.waitFor(() => expect(commander.device?.settings?.brightnessPercent).not.toBe(12));
    expect(access.paired).toBe(true);

    expect(await access.reset({ settings: false, profiles: false, pairings: true })).toMatchObject({ ok: true });
    await vi.waitFor(() => expect(access.pairings).toEqual([]));
    expect(await keyring.read(uid)).toBeNull();
  });

  it('resets a deck on its own cable, and the pictures of its keys are gone for Studio too', async () => {
    expect(access.resets).toBe('core');
    await commander.disconnect();
    const deck = virtualModule(ModuleType.DECK, 3);
    device = new VirtualCommander({ modules: [deck] });
    // The virtual device speaks as its core: here the deck is alone on the cable.
    Object.defineProperty(device, 'core', { get: () => deck });
    await connect();
    await vi.waitFor(() => expect(commander.device?.storage?.files).toEqual([]));
    expect(access.resets).toBe('deck');

    const content = new Uint8Array(64);
    // A picture is known by the start of its hash.
    const hash = Buffer.from(await crypto.subtle.digest('SHA-256', content)).toString('hex');
    const picture = { id: hash.slice(0, 16), name: 'Logo', format: 'gif', length: 64, content } as const;
    expect(await commander.sendPicture(picture)).toMatchObject({ ok: true });
    expect(commander.device?.storage?.files).toHaveLength(1);
    expect(await access.reset({ settings: false, profiles: true, pairings: false })).toMatchObject({ ok: true });
    await vi.waitFor(() => expect(commander.device?.storage?.files).toEqual([]));
    expect(commander.status).toBe('connected');
  });

  it('leaves the shop mode with the answer of Moonbase to the service challenge', async () => {
    const ecdsa = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' };
    const pair = await crypto.subtle.generateKey(ecdsa, true, ['sign', 'verify']);
    device.unlock.serviceKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    device.demo.shopMode = true;
    device.demo.report();
    await vi.waitFor(() => expect(access.shopMode).toBe(true));

    const answer = async () => {
      const signed = serviceMessage(uidBytes(commander.device!.uid), device.unlock.challenge().serviceNonce);
      return Buffer.from(await crypto.subtle.sign(ecdsa, pair.privateKey, signed)).toString('base64url');
    };
    const good = await answer();
    expect(await access.open('not an answer', 'service')).toEqual({ ok: false, reason: 'wrong' });
    expect(await access.open('A'.repeat(86), 'service')).toEqual({ ok: false, reason: 'wrong' });
    expect(access.shopMode).toBe(true);
    // Pasted from a message, with its line breaks.
    expect(await access.open(good.replace(/(.{40})/g, '$1\n'), 'service')).toEqual({ ok: true });
    await vi.waitFor(() => expect(access.shopMode).toBe(false));
  });
});
