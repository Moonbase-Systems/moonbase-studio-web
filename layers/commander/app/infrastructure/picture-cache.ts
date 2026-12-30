import type { CommanderPicture } from '../models/commander-picture.domain';
import { createObjectDatabase } from './object-database';

const run = createObjectDatabase('moonbase-commander', 'pictures', 'id');

/**
 * Pictures made in this browser. The device tells only their names and never sends them back, so
 * Studio keeps them to show them, and to send them to another set.
 */
export const pictureCache = {
  read: (id: string): Promise<CommanderPicture | undefined> => run('readonly', (store) => store.get(id)),
  write: async (picture: CommanderPicture): Promise<void> => {
    await run('readwrite', (store) => store.put(picture));
  },
};
