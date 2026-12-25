import { LIMITS } from '@moonbase/commander-protocol';
import { z } from 'zod';

import type { CommanderModule } from '../models/commander-device.domain';
import { type CommanderPicture, pictureOf } from '../models/commander-picture.domain';
import type { CommanderProfile } from '../models/commander-profile.domain';
import { decodeProfile, encodeProfile, profileFits } from './commander-profile-messages';

/** A profile outside the device, with the pictures of its keys. */

const FORMAT = 'moonbase-commander-profile';
const VERSION = 1;
export const PROFILE_FILE_ENDING = '.commander.json';

const fileSchema = z.object({
  format: z.literal(FORMAT),
  version: z.literal(VERSION),
  /** The set the profile was made on. Another set has other identifiers, so the kind of a module leads to its double. */
  modules: z.array(z.object({ uid: z.string(), type: z.string() })),
  /** As the device keeps it. */
  profile: z.base64(),
  pictures: z.array(z.object({ format: z.enum(['jpeg', 'gif']), name: z.string(), content: z.base64() })),
});

const toBase64 = (bytes: Uint8Array): string => {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(text);
};

const fromBase64 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text), (character) => character.charCodeAt(0));

/** From the left end of the set to the right one, so two strips of a kind keep their order. */
const inOrder = (modules: readonly CommanderModule[]): CommanderModule[] => {
  const place = ({ edge, position }: CommanderModule) =>
    edge === 'left' ? -position : edge === 'right' ? position : 0;
  return [...modules].sort(
    (left, right) => place(left) - place(right) || (left.bay?.slot ?? 0) - (right.bay?.slot ?? 0),
  );
};

export const packProfile = (
  profile: CommanderProfile,
  modules: readonly CommanderModule[],
  pictures: readonly CommanderPicture[],
): string =>
  JSON.stringify({
    format: FORMAT,
    version: VERSION,
    modules: inOrder(modules).map(({ uid, type }) => ({ uid, type })),
    profile: toBase64(encodeProfile(profile)),
    pictures: pictures.map(({ format, name, content }) => ({ format, name, content: toBase64(content) })),
  } satisfies z.input<typeof fileSchema>);

export type UnpackedProfile = {
  profile: CommanderProfile;
  pictures: CommanderPicture[];
  /** Actions and key screens of modules this set does not have. */
  leftOut: number;
};

/** Reads a file for the set that is connected now. `null`: this is not a profile Studio can use. */
export const unpackProfile = async (
  text: string,
  modules: readonly CommanderModule[],
): Promise<UnpackedProfile | null> => {
  try {
    const file = fileSchema.parse(JSON.parse(text));
    const profile = decodeProfile(fromBase64(file.profile));
    const pictures = await Promise.all(
      file.pictures.map(({ format, name, content }) => pictureOf(format, name, fromBase64(content))),
    );
    if (!profileFits(profile) || pictures.some(({ length }) => length > LIMITS.keyFileBytes)) {
      return null;
    }

    const doubles = new Map<string, string>();
    const free = inOrder(modules);
    const take = (from: string, matches: (module: CommanderModule) => boolean) => {
      const index = free.findIndex(matches);
      const [found] = index < 0 ? [] : free.splice(index, 1);
      if (found) {
        doubles.set(from, found.uid);
      }
    };
    file.modules.forEach(({ uid }) => take(uid, (module) => module.uid === uid));
    file.modules
      .filter(({ uid }) => !doubles.has(uid))
      .forEach(({ uid, type }) => take(uid, (module) => module.type === type));

    const moved = <T extends CommanderProfile['mappings'][number] | CommanderProfile['faces'][number]>(items: T[]) =>
      items.flatMap((item) => {
        const moduleUid = doubles.get(item.control.moduleUid);
        return moduleUid ? [{ ...item, control: { ...item.control, moduleUid } }] : [];
      });
    const next = { ...profile, revision: 0, mappings: moved(profile.mappings), faces: moved(profile.faces) };
    return {
      profile: next,
      pictures,
      leftOut: profile.mappings.length + profile.faces.length - next.mappings.length - next.faces.length,
    };
  } catch {
    return null;
  }
};

/** A name every system accepts. */
export const profileFileName = (name: string): string =>
  `${name.replace(/[^\p{L}\p{N}_-]+/gu, ' ').trim() || 'profile'}${PROFILE_FILE_ENDING}`;
