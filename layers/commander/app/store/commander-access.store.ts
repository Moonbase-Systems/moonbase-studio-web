import { provePairing, proveRecovery, proveTrust, readServiceAnswer } from '@moonbase/commander-protocol';
import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import { browserKeyring } from '../infrastructure/browser-keyring';
import type {
  CommanderCodeKind,
  CommanderKey,
  CommanderPairRefusal,
  CommanderUnlockRefusal,
  CommanderUnlockResult,
} from '../models/commander-access.domain';
import { type CommanderResetScope, isClosed } from '../models/commander-device.domain';
import type { CommanderRefusal, CommanderResult } from '../models/commander-profile.domain';
import type { CommanderKeyring } from '../ports/commander-keyring';
import { useCommanderStore } from './commander.store';

export type CommanderAccessRefusal = CommanderPairRefusal | CommanderUnlockRefusal | CommanderRefusal;

const idText = ({ id }: CommanderKey) => Array.from(id, (byte) => byte.toString(16).padStart(2, '0')).join('');

/** The pairing of this browser with the Commander, and what it opens: the shop mode and the lock of the device. */
export const useCommanderAccessStore = defineStore(STORE_KEYS.COMMANDER_ACCESS, () => {
  const commander = useCommanderStore();
  let keyring: CommanderKeyring = browserKeyring;

  const key = shallowRef<CommanderKey | null>(null);
  const pairing = ref(false);
  /** The device shows the question for its code. */
  const asked = ref(false);

  const uid = computed(() => commander.device?.uid ?? null);
  const ownId = computed(() => (key.value ? idText(key.value) : null));
  const pairings = computed(() => commander.device?.pairings ?? null);
  const paired = computed(() => pairings.value?.some(({ id }) => id === ownId.value) ?? false);
  const others = computed(() => pairings.value?.filter(({ id }) => id !== ownId.value) ?? []);
  const shopMode = computed(() => commander.device?.shopMode ?? false);
  const lock = computed(() => commander.device?.lock ?? null);
  /** The device takes no changes from this Studio now. */
  const closed = computed(() => shopMode.value || (commander.device !== null && isClosed(commander.device)));

  /** Where the keys are. Call it before the connection. */
  function keepIn(next: CommanderKeyring) {
    keyring = next;
  }

  async function forget(deviceUid: string) {
    if (uid.value === deviceUid) {
      key.value = null;
    }
    await keyring.remove(deviceUid).catch(() => undefined);
  }

  watch(
    uid,
    async (deviceUid) => {
      key.value = null;
      if (deviceUid) {
        // Without the store of the browser this Studio is just not paired.
        const kept = await keyring.read(deviceUid).catch(() => null);
        if (uid.value === deviceUid && !key.value) {
          key.value = kept;
        }
      }
    },
    { immediate: true, flush: 'sync' },
  );

  /** A paired Studio works also while the device is locked. The trust ends with the connection. */
  watch([key, () => lock.value?.kind ?? null, () => lock.value?.trusted ?? false, shopMode], async () => {
    const own = key.value;
    const deviceUid = uid.value;
    if (!own || !deviceUid || !lock.value?.kind || lock.value.trusted || shopMode.value) {
      return;
    }
    const result = await commander.unlock((device, challenge) => proveTrust(device, challenge, own));
    if (!result.ok && result.reason === 'unknown-pairing' && key.value === own) {
      await forget(deviceUid);
    }
  });

  async function pair(name: string): Promise<{ ok: true } | { ok: false; reason: CommanderPairRefusal }> {
    const deviceUid = uid.value;
    if (!deviceUid) {
      return { ok: false, reason: 'no-connection' };
    }
    const before = ownId.value;
    pairing.value = true;
    try {
      const result = await commander.pair(name, (open) => (asked.value = open));
      if (!result.ok) {
        return result;
      }
      // A trusted Studio takes a pairing back without the code, which the person has just entered.
      if (lock.value?.kind && !lock.value.trusted) {
        await commander.unlock((device, challenge) => proveTrust(device, challenge, result.key));
      }
      try {
        await keyring.write(deviceUid, result.key);
      } catch {
        await commander.removePairing(idText(result.key));
        return { ok: false, reason: 'not-kept' };
      }
      if (uid.value === deviceUid) {
        key.value = result.key;
        if (before && pairings.value?.some(({ id }) => id === before)) {
          await commander.removePairing(before);
        }
      }
      return { ok: true };
    } finally {
      pairing.value = false;
    }
  }

  async function unpair(id: string): Promise<CommanderRefusal | null> {
    const deviceUid = uid.value;
    const own = id === ownId.value;
    const result = await commander.removePairing(id);
    if (!result.ok && result.reason !== 'not-found') {
      return result.reason;
    }
    if (own && deviceUid) {
      await forget(deviceUid);
    }
    return null;
  }

  /** What a reset erases: the device on the cable. A core erases its decks only when it is asked to. */
  const resets = computed(() => {
    const type = commander.device?.modules.find((module) => module.uid === uid.value)?.type;
    return type === 'core' || type === 'deck' ? type : null;
  });

  /** Back to the factory state. The device forgets this Studio with the pairings, so the key here is worth nothing. */
  async function reset(scope: CommanderResetScope): Promise<CommanderResult> {
    const deviceUid = uid.value;
    const result = await commander.factoryReset(scope);
    if (!result.ok) {
      return result;
    }
    if (scope.pairings && deviceUid) {
      await forget(deviceUid);
    }
    return result;
  }

  /** Ends the shop mode. Without the shop mode it takes the lock off the device. */
  async function open(code?: string, kind: CommanderCodeKind = 'recovery'): Promise<CommanderUnlockResult> {
    const own = key.value;
    const deviceUid = uid.value;
    if (code !== undefined) {
      return commander.unlock(async (device, challenge) =>
        kind === 'service' ? readServiceAnswer(code) : proveRecovery(device, challenge, code),
      );
    }
    if (!own || !deviceUid) {
      return { ok: false, reason: 'unknown-pairing' };
    }
    const result = await commander.unlock((device, challenge) => provePairing(device, challenge, own));
    if (!result.ok && result.reason === 'unknown-pairing' && key.value === own) {
      await forget(deviceUid);
    }
    return result;
  }

  return {
    ownId,
    pairings,
    paired,
    others,
    pairing,
    asked,
    shopMode,
    lock,
    closed,
    keepIn,
    pair,
    unpair,
    resets,
    reset,
    open,
  };
});
