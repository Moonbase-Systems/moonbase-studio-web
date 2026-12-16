import {
  OVERLAY_BUS_VOICE_LIMIT,
  OVERLAY_SOUND_VOICE_LIMIT,
  type OverlayRestartPolicy,
  type OverlaySceneChangePolicy,
} from '../models/overlay-sound.domain';

export type OverlayRuntimeInstance = {
  id: string;
  soundId: string;
};

export type OverlayPlaybackBook = {
  instances: OverlayRuntimeInstance[];
};

export type OverlayPlayDecision = { kind: 'ignore' } | { kind: 'start'; stopInstanceIds: string[] };

export type OverlaySoundRules = {
  id: string;
  restartPolicy: OverlayRestartPolicy;
};

export const emptyOverlayPlaybackBook = (): OverlayPlaybackBook => ({
  instances: [],
});

const copyBook = (book: OverlayPlaybackBook): OverlayPlaybackBook => ({
  instances: book.instances.map((item) => ({ ...item })),
});

/**
 * `allow` layers a new voice on the ones that play. A sound that already has its limit of voices,
 * or a full bus, ignores the call. `restart` stops this sound's own voices and starts one, as long
 * as the other sounds leave a slot on the bus.
 */
export const decideOverlayPlay = (input: {
  book: OverlayPlaybackBook;
  sound: OverlaySoundRules;
}): OverlayPlayDecision => {
  const { book, sound } = input;
  const own = book.instances.filter((item) => item.soundId === sound.id);
  if (sound.restartPolicy === 'restart') {
    const remaining = book.instances.length - own.length;
    if (remaining >= OVERLAY_BUS_VOICE_LIMIT) {
      return { kind: 'ignore' };
    }
    return { kind: 'start', stopInstanceIds: own.map((item) => item.id) };
  }
  if (own.length < OVERLAY_SOUND_VOICE_LIMIT && book.instances.length < OVERLAY_BUS_VOICE_LIMIT) {
    return { kind: 'start', stopInstanceIds: [] };
  }
  return { kind: 'ignore' };
};

export const acceptOverlayPlay = (book: OverlayPlaybackBook, decision: OverlayPlayDecision): OverlayPlaybackBook => {
  if (decision.kind === 'ignore') {
    return book;
  }
  const stopping = new Set(decision.stopInstanceIds);
  const next = copyBook(book);
  next.instances = next.instances.filter((item) => !stopping.has(item.id));
  return next;
};

export const noteOverlayInstance = (
  book: OverlayPlaybackBook,
  instance: OverlayRuntimeInstance,
): OverlayPlaybackBook => {
  const next = copyBook(book);
  next.instances = [...next.instances, { ...instance }];
  return next;
};

export const dropOverlayInstance = (
  book: OverlayPlaybackBook,
  instanceId: string,
): { book: OverlayPlaybackBook; soundId: string | null } => {
  const found = book.instances.find((item) => item.id === instanceId);
  if (!found) {
    return { book, soundId: null };
  }
  const next = copyBook(book);
  next.instances = next.instances.filter((item) => item.id !== instanceId);
  return { book: next, soundId: found.soundId };
};

export const stopAllOverlayPlayback = (
  book: OverlayPlaybackBook,
): { book: OverlayPlaybackBook; stoppedIds: string[] } => ({
  book: emptyOverlayPlaybackBook(),
  stoppedIds: book.instances.map((item) => item.id),
});

export const overlayStopsForSceneChange = (
  policy: OverlaySceneChangePolicy,
  book: OverlayPlaybackBook,
): { stoppedIds: string[]; book: OverlayPlaybackBook } => {
  if (policy === 'stop-all-overlay-sounds') {
    return stopAllOverlayPlayback(book);
  }
  return { stoppedIds: [], book };
};
