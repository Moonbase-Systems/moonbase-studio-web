import { sameChannelSet } from './film-sound-proof';

/** One channel that carries a film, with the film sources whose canvas `<video>` it steers. */
export type FilmChannelSources = { channelId: string; sourceIds: readonly string[] };

/**
 * Hands the films to Bridge or back, and steers the ones Bridge plays.
 *
 * - A film channel Bridge does not deliver (or gives no position for) is released first: the
 *   canvas film gets rate 1, and only then is `publish` told, which lets the browser unmute its
 *   own copy of the sound. That copy must never play at a corrected rate.
 * - `positions` is the `positionMs` of each channel of the newest `audio.levels`, or `null` when
 *   this call is not a new reading: then a film that Bridge plays is left as it is.
 */
export const handFilmChannels = (input: {
  films: readonly FilmChannelSources[];
  current: ReadonlySet<string>;
  next: ReadonlySet<string>;
  positions: ReadonlyMap<string, number | null | undefined> | null;
  steer: (sourceId: string, positionMs: number | null) => void;
  publish: (next: ReadonlySet<string>) => void;
}): void => {
  const { films, current, next, positions, steer, publish } = input;
  for (const film of films) {
    const onBridge = next.has(film.channelId);
    const position = onBridge ? (positions?.get(film.channelId) ?? null) : null;
    if (!onBridge || positions !== null) {
      for (const sourceId of film.sourceIds) {
        steer(sourceId, position);
      }
    }
  }
  if (!sameChannelSet(next, current)) {
    publish(next);
  }
};
