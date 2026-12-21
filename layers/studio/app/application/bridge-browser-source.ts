import type { SourceError } from '../models/bridge/contract.generated';

/** A note under the inspector card of a web page source. Each has a text in both languages. */
export type BrowserSourceNote = 'noFeature' | 'pageFailed' | 'crashed' | 'noAudio';

/**
 * Which note, if any, a web page source gets from Bridge. Only with a usable session.
 * The order is: no `browser_source` feature, Bridge's open error (`page_failed`, `browser_crashed`),
 * then page sound on without `browser_audio`. The notes never name the page address.
 */
export const browserSourceNote = (input: {
  sessionUsable: boolean;
  drawsBrowserSources: boolean;
  playsBrowserAudio: boolean;
  pageAudio: boolean;
  error?: SourceError | undefined;
}): BrowserSourceNote | null => {
  if (!input.sessionUsable) {
    return null;
  }
  if (!input.drawsBrowserSources) {
    return 'noFeature';
  }
  if (input.error?.code === 'page_failed') {
    return 'pageFailed';
  }
  if (input.error?.code === 'browser_crashed') {
    return 'crashed';
  }
  return input.pageAudio && !input.playsBrowserAudio ? 'noAudio' : null;
};
