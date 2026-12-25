import type { SourceError } from '../models/bridge/contract.generated';
import type { PackageView } from './director-modules-view';

/** A note under the inspector card of a web page source. Each has a text in both languages. */
export type BrowserSourceNote =
  | 'noFeature'
  | 'engineMissing'
  | 'engineDownloading'
  | 'engineUnpacking'
  | 'engineFailed'
  | 'pageFailed'
  | 'crashed'
  | 'noAudio'
  | 'limitsLinux';

const engineNote = (engine: PackageView): BrowserSourceNote | null => {
  switch (engine.status) {
    case 'missing':
      return 'engineMissing';
    case 'downloading':
      return engine.percent === 100 ? 'engineUnpacking' : 'engineDownloading';
    case 'failed':
      return 'engineFailed';
    default:
      return null;
  }
};

/**
 * Which note, if any, a web page source gets from Bridge. Only with a usable session.
 * The order is: the engine Bridge downloads on Linux (`engine`, `null` where there is no such package),
 * no `browser_source` feature, Bridge's open error (`page_failed`, `browser_crashed`), then what a page
 * lacks on Program. A `ready` engine counts as the feature: Bridge adds the name only to the hello of
 * the next connection. The notes never name the page address.
 */
export const browserSourceNote = (input: {
  sessionUsable: boolean;
  drawsBrowserSources: boolean;
  playsBrowserAudio: boolean;
  onLinux: boolean;
  engine: PackageView | null;
  error?: SourceError | undefined;
}): BrowserSourceNote | null => {
  if (!input.sessionUsable) {
    return null;
  }
  const engine = input.engine ? engineNote(input.engine) : null;
  if (engine) {
    return engine;
  }
  if (!input.drawsBrowserSources && input.engine?.status !== 'ready') {
    return 'noFeature';
  }
  if (input.error?.code === 'page_failed') {
    return 'pageFailed';
  }
  if (input.error?.code === 'browser_crashed') {
    return 'crashed';
  }
  if (input.playsBrowserAudio) {
    return null;
  }
  return input.onLinux ? 'limitsLinux' : 'noAudio';
};
