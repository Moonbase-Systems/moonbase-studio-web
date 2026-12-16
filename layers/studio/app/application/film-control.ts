import type { MediaAction } from '../models/bridge/contract.generated';
import type { FilmAction, FilmState } from '../playback/film-transport';

/**
 * What the four film buttons may tell Bridge, and what they must say about it.
 *
 * The click always acts on the canvas film and the small preview. It reaches the stream only when
 * Bridge has the document of this tab and `media_control`. Pure: the caller supplies the facts.
 */
export type FilmControlFacts = {
  /** Connected, with a handshake done. */
  bridgeOnline: boolean;
  /** Bridge advertises `media_control` (contract 1.12). */
  hasMediaControl: boolean;
  /** Bridge's loaded project is this tab's. */
  sameProject: boolean;
  /** Bridge delivers this film's sound now (`film-sound-proof.ts`): it is live for the film. */
  filmOnBridge: boolean;
  /** The last `media.control` was refused or got no answer. */
  refusal: 'refused' | 'timeout' | null;
};

/** One line under the buttons, as a key of `studio.properties.animation.stream`. */
export type FilmStreamNotice = 'noBridge' | 'otherProject' | 'unsupported' | 'refused' | null;

export const canSendFilmControl = (facts: FilmControlFacts): boolean =>
  facts.bridgeOnline && facts.sameProject && facts.hasMediaControl;

export const filmStreamNotice = (facts: FilmControlFacts): FilmStreamNotice => {
  if (!facts.bridgeOnline) {
    return 'noBridge';
  }
  if (!facts.sameProject) {
    return 'otherProject';
  }
  if (!facts.hasMediaControl) {
    return 'unsupported';
  }
  return facts.refusal ? 'refused' : null;
};

/**
 * Pause and Stop are off while Bridge delivers the film but cannot follow them: the picture and
 * the sound on Program would go on, and the buttons would say otherwise.
 */
export const filmPauseStopDisabled = (facts: FilmControlFacts): boolean =>
  facts.bridgeOnline && facts.sameProject && !facts.hasMediaControl && facts.filmOnBridge;

/**
 * The command for a click. Play after the film ended is `restart`, because Bridge's film may be
 * at another position than the canvas.
 */
export const mediaActionFor = (action: FilmAction, stateBefore: FilmState | null): MediaAction =>
  action === 'play' && stateBefore === 'ended' ? 'restart' : action;

/**
 * A film sounds in the headphones but not on Program: Bridge does not deliver it, and it plays in
 * the browser. A film that is paused, stopped or ended sounds nowhere, so there is nothing to say.
 */
export const filmPlaysOnlyInBrowser = (
  channels: readonly { id: string; sourceIds: readonly string[] }[],
  previewChannelIds: readonly string[],
  states: Readonly<Record<string, FilmState | undefined>>,
): boolean =>
  channels.some(
    (channel) =>
      previewChannelIds.includes(channel.id) && channel.sourceIds.some((sourceId) => states[sourceId] === 'playing'),
  );
