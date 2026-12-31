import type { MessageInitShape } from '@bufbuild/protobuf';
import type { LongTermKey, UnlockChallenge, UnlockSchema } from '@moonbase/commander-protocol';

import type { CommanderRefusal } from './commander-profile.domain';

/** The lock a person sets on the device. */
export type CommanderLock = {
  /** `null`: none is set. */
  kind: 'pin' | 'pattern' | null;
  /** It waits for the code. */
  locked: boolean;
  /** Without use until it locks itself. 0: only by hand and after a start. */
  minutes: number;
  /** This Studio has proved its pairing, so it works also while the device is locked. */
  trusted: boolean;
};

/** The times the device offers, on its screen too. */
export const LOCK_MINUTES = [1, 5, 15, 60, 0] as const;

export type CommanderLockChange = { minutes?: number; now?: boolean };

export const NO_LOCK: CommanderLock = { kind: null, locked: false, minutes: 0, trusted: false };

/** An app the device knows. */
export type CommanderPairing = { id: string; name: string };

/** The key of a pairing. It stays in this browser and cannot be read out of it, also not by Studio. */
export type CommanderKey = LongTermKey;

/** Makes the proof for a challenge of the device with this UID. */
export type CommanderProof = (
  uid: Uint8Array,
  challenge: UnlockChallenge,
) => Promise<MessageInitShape<typeof UnlockSchema>>;

/** A code of the owner: shown once by the device, or signed by Moonbase for its challenge. */
export type CommanderCodeKind = 'recovery' | 'service';

export type CommanderUnlockRefusal =
  | CommanderRefusal
  /** The code or the key is wrong. */
  | 'wrong'
  /** The device does not know this pairing any more. */
  | 'unknown-pairing'
  /** Too many wrong codes. */
  | 'paused';

export type CommanderUnlockResult =
  | { ok: true }
  | { ok: false; reason: CommanderUnlockRefusal; /** Until the next try. */ seconds?: number };

export type CommanderPairRefusal =
  | CommanderRefusal
  /** The person left the question for the code. */
  | 'rejected'
  | 'expired'
  /** This browser cannot keep the key. */
  | 'not-kept';

export type CommanderPairResult = { ok: true; key: CommanderKey } | { ok: false; reason: CommanderPairRefusal };
