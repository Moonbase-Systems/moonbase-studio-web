import { defineStore } from 'pinia';
import { computed, shallowRef } from 'vue';

import { STORE_KEYS } from '../../../core/app/constants/store-keys';
import type { KeyIconId } from '../application/commander-icons';
import { renderIcon } from '../infrastructure/key-picture-renderer';
import { pictureCache } from '../infrastructure/picture-cache';
import type { CommanderKeyFile, CommanderPicture } from '../models/commander-picture.domain';
import { useCommanderStore } from './commander.store';

/** Pictures of the deck keys: the ones made here, their addresses for the page, and the last pictures of the cameras. */
export const useCommanderPicturesStore = defineStore(STORE_KEYS.COMMANDER_PICTURES, () => {
  const commander = useCommanderStore();
  const known = shallowRef<ReadonlyMap<string, CommanderPicture>>(new Map());
  const urls = shallowRef<ReadonlyMap<string, string>>(new Map());
  /** Address of the last still, by the id of its source. */
  const stills = shallowRef<ReadonlyMap<string, string>>(new Map());
  const icons = new Map<KeyIconId, ReturnType<typeof renderIcon>>();
  const asked = new Set<string>();

  const put = (picture: CommanderPicture) => {
    if (!known.value.has(picture.id)) {
      known.value = new Map(known.value).set(picture.id, picture);
      const url = URL.createObjectURL(new Blob([picture.content], { type: `image/${picture.format}` }));
      urls.value = new Map(urls.value).set(picture.id, url);
    }
  };

  /** Keeps a picture for this session and the next ones. */
  function add(picture: CommanderPicture) {
    put(picture);
    // Without the cache the picture still works until the page is closed.
    pictureCache.write(picture).catch(() => undefined);
  }

  async function find(id: string): Promise<CommanderPicture | null> {
    const here = known.value.get(id);
    if (here) {
      return here;
    }
    const kept = await pictureCache.read(id).catch(() => undefined);
    if (kept) {
      put(kept);
    }
    return kept ?? null;
  }

  /** Brings a picture out of the cache, for `urls`. */
  function show(id: string) {
    if (id && !asked.has(id)) {
      asked.add(id);
      void find(id);
    }
  }

  const onDevice = computed(() => new Map(commander.device?.storage?.files.map((file) => [file.id, file])));
  /** What is known of a picture, made here or listed by the device. */
  const about = (id: string): CommanderKeyFile | null => known.value.get(id) ?? onDevice.value.get(id) ?? null;

  /** Both files of an icon key. */
  async function icon(id: KeyIconId) {
    let made = icons.get(id);
    if (!made) {
      made = renderIcon(id);
      icons.set(id, made);
      // A failed one can be tried again.
      made.catch(() => icons.delete(id));
    }
    const files = await made;
    add(files.off);
    add(files.on);
    return files;
  }

  /** Cameras a key on the page shows, with the number of such keys. */
  const watched = shallowRef<ReadonlyMap<string, number>>(new Map());
  const count = (sourceId: string, by: number) => {
    const next = new Map(watched.value);
    const keys = (next.get(sourceId) ?? 0) + by;
    if (keys > 0) {
      next.set(sourceId, keys);
    } else {
      next.delete(sourceId);
    }
    watched.value = next;
  };
  /** Asks for the picture of a camera until the returned function is called. */
  function watchCamera(sourceId: string): () => void {
    count(sourceId, 1);
    return () => count(sourceId, -1);
  }

  function showStill(sourceId: string, jpeg: Uint8Array<ArrayBuffer>) {
    const old = stills.value.get(sourceId);
    stills.value = new Map(stills.value).set(sourceId, URL.createObjectURL(new Blob([jpeg], { type: 'image/jpeg' })));
    if (old) {
      URL.revokeObjectURL(old);
    }
  }

  return { known, urls, stills, watched, add, find, show, about, icon, watchCamera, showStill };
});
