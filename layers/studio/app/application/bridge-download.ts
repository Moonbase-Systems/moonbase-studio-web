import { BRIDGE_RELEASES_PAGE_URL, type BridgeRelease } from '../models/bridge-release.domain';

/** The address of the Bridge installer, only when it is a valid `https:` URL. */
export const bridgeDownloadHref = (url: unknown): string | null => {
  if (typeof url !== 'string' || url === '') {
    return null;
  }
  try {
    return new URL(url).protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
};

export type BridgeDownloadPlatform = 'windows-x64' | 'other' | 'unknown';

export type BridgeDownloadLink = {
  href: string;
  /** Version on the button, `null` while the newest release is not known. */
  version: string | null;
  /** The link leads to an installer for this computer. `false`: say that Bridge is Windows x64 only. */
  packaged: boolean;
};

/**
 * Where "Download Bridge" leads: the override when it is a valid https address, else the installer
 * of the newest release (Windows x64 only), else the release page.
 */
export const bridgeDownloadLink = (
  override: unknown,
  release: BridgeRelease | null,
  platform: BridgeDownloadPlatform,
): BridgeDownloadLink => {
  const installer = platform === 'windows-x64' ? (release?.installerUrl ?? null) : null;
  return {
    href: bridgeDownloadHref(override) ?? installer ?? release?.pageUrl ?? BRIDGE_RELEASES_PAGE_URL,
    version: release?.version ?? null,
    packaged: platform !== 'other',
  };
};

/**
 * The computer the installer is for. Bridge's own `hello` decides when it is connected. Without it
 * the browser's user agent does: it cannot tell Windows ARM, which runs the x64 installer too.
 */
export const bridgePlatform = (
  hello: { os: string; arch: string } | null,
  userAgent: string | null,
): BridgeDownloadPlatform => {
  if (hello) {
    return hello.os === 'windows' && hello.arch === 'x86_64' ? 'windows-x64' : 'other';
  }
  if (!userAgent) {
    return 'unknown';
  }
  return /Windows/.test(userAgent) ? 'windows-x64' : 'other';
};

/**
 * Offer the Bridge update: older than the newest release, too old for the project format, or on an
 * older contract. A newer contract major than Studio's is Studio's to update, not Bridge's.
 */
export const bridgeNeedsUpdate = (input: {
  status: string;
  /** Contract major of an `incompatible` Bridge. */
  contractMajor: number | null;
  studioMajor: number;
  outdated: boolean;
  /** Bridge refused the project with `unsupported_format`. */
  refusedFormat: boolean;
}): boolean => {
  if (input.status === 'connected') {
    return input.outdated || input.refusedFormat;
  }
  if (input.status === 'incompatible') {
    return input.outdated || (input.contractMajor !== null && input.contractMajor < input.studioMajor);
  }
  return false;
};
