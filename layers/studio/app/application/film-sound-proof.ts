import { LEVEL_FLOOR_DB } from '../models/audio.domain';

/**
 * Bridge may mix the sound of a film (`visual_audio`), but it can fail to deliver it: the renderer
 * sleeps without a consumer, a "Once" film has ended, the decoder has failed. The browser mutes a
 * film's channel in the headphones only while Bridge proves it delivers that film's sound.
 *
 * A visual channel has exactly one source, so the channel's level is the proof. Contract 1.11 has
 * no flag for it, so the proof is a level above the floor. Contract 1.12 adds `live` to a channel
 * of `audio.levels`; when Bridge sends it, it replaces the level.
 */

/** Without a reading above the floor for this long, Bridge's sound does not count as delivered. */
export const FILM_PROOF_MS = 1500;

/** A level this far above the floor is sound. The floor itself is silence or no input. */
export const FILM_LEVEL_MARGIN_DB = 1;

export type FilmChannelProof = {
  /** Bridge delivers this film's sound, and the browser keeps it out of the monitor. */
  onBridge: boolean;
  /** When Bridge's level was last above the floor. */
  bridgeLoudAt: number | null;
  /** When the browser's own reading of the film was last above the floor. */
  browserLoudAt: number | null;
};

export type FilmProof = Readonly<Record<string, FilmChannelProof>>;

export type BridgeFilmReading = {
  channelId: string;
  peakDb: number;
  /** Contract 1.12: the channel's input delivered packets in the last 200 ms. */
  live?: boolean;
};

export const emptyFilmProof: FilmProof = {};

const loud = (peakDb: number | undefined): boolean =>
  peakDb !== undefined && peakDb > LEVEL_FLOOR_DB + FILM_LEVEL_MARGIN_DB;

/**
 * The proof after one more reading.
 *
 * - `bridge` null means Bridge gives no readings (it does not mix this document, went away, or
 *   fell silent on the wire): nothing is proven, and the browser plays at once.
 * - With `live` the flag decides. Without it, a level above the floor proves it, at once.
 * - Without the flag, a quiet passage must not hand the film back and forth. A proven film stays
 *   Bridge's through silence, until the browser, which keeps measuring the film behind its muted
 *   send, hears sound for `FILM_PROOF_MS` after Bridge's level was last above the floor. A film
 *   that never was proven is the browser's.
 */
export const stepFilmProof = (input: {
  previous: FilmProof;
  /** The visual channels of the document. Others have no entry. */
  channelIds: readonly string[];
  bridge: readonly BridgeFilmReading[] | null;
  browser: Readonly<Record<string, { peakDb: number } | undefined>>;
  now: number;
}): FilmProof => {
  const { previous, channelIds, bridge, browser, now } = input;
  if (bridge === null) {
    return emptyFilmProof;
  }
  const next: Record<string, FilmChannelProof> = {};
  for (const channelId of channelIds) {
    const before = previous[channelId] ?? { onBridge: false, bridgeLoudAt: null, browserLoudAt: null };
    const reading = bridge.find((item) => item.channelId === channelId);
    const browserLoudAt = loud(browser[channelId]?.peakDb) ? now : before.browserLoudAt;
    let { bridgeLoudAt } = before;
    let onBridge: boolean;
    if (reading?.live !== undefined) {
      onBridge = reading.live;
      bridgeLoudAt = loud(reading.peakDb) ? now : bridgeLoudAt;
    } else if (loud(reading?.peakDb)) {
      bridgeLoudAt = now;
      onBridge = true;
    } else {
      onBridge =
        before.onBridge &&
        !(bridgeLoudAt !== null && browserLoudAt !== null && browserLoudAt - bridgeLoudAt >= FILM_PROOF_MS);
    }
    next[channelId] = { onBridge, bridgeLoudAt, browserLoudAt };
  }
  return next;
};

/** The channels whose film Bridge delivers. */
export const filmChannelsOnBridge = (proof: FilmProof): ReadonlySet<string> =>
  new Set(Object.entries(proof).flatMap(([channelId, item]) => (item.onBridge ? [channelId] : [])));

/** The same set. Used to avoid a new engine snapshot when nothing changed. */
export const sameChannelSet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  a.size === b.size && [...a].every((id) => b.has(id));
