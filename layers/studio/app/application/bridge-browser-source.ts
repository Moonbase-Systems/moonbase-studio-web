import type { BridgeHello, DirectorModule, SourceError } from '../models/bridge/contract.generated';
import type { MonitorSplit } from './bridge-monitor';
import { BROWSER_PACKAGE_ID, type PackageView } from './director-modules-view';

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
  | 'noAudioLinux'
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
    return input.onLinux ? 'limitsLinux' : null;
  }
  return input.onLinux ? 'noAudioLinux' : 'noAudio';
};

/**
 * Bridge puts the sound of web pages on Program. A Bridge that installs the engine while it runs names
 * `browser_audio` only in the hello of the next connection, so with contract 1.25 a `ready` engine and
 * the mix count as the feature.
 */
export const bridgePlaysPages = (hello: BridgeHello, modules: readonly DirectorModule[] | null): boolean => {
  const { features } = hello.capabilities;
  if (features.includes('browser_audio')) {
    return true;
  }
  return (
    hello.contract.major === 1 &&
    hello.contract.minor >= 25 &&
    features.includes('audio_mix') &&
    (modules?.some((item) => item.id === BROWSER_PACKAGE_ID && item.state === 'ready') ?? false)
  );
};

/** What the preview of a page may do. Without `autoplay` the browser keeps its sound off. */
export type PageFramePolicy = 'autoplay' | "autoplay 'none'";

/**
 * The preview in Studio is a second copy of the page, and it plays in this tab. When the page has a
 * channel and Bridge plays the monitor, that copy is silent, so the operator hears the page once.
 */
export const pageFramePolicy = (input: {
  hasChannel: boolean;
  playsBrowserAudio: boolean;
  monitor: MonitorSplit['player'];
}): PageFramePolicy =>
  input.hasChannel && input.playsBrowserAudio && input.monitor === 'bridge' ? "autoplay 'none'" : 'autoplay';
