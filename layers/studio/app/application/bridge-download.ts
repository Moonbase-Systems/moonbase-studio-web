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

export type BridgeDownloadPlatform = 'windows-x64' | 'linux-x64' | 'linux-arm64' | 'other' | 'unknown';

/** The sentence beside the link, when the visitor needs one. */
export type BridgeDownloadNote = 'windows-only' | 'windows-and-linux' | 'linux-missing' | 'linux-install';

export type BridgeDownloadLink = {
  href: string;
  /** Version on the button, `null` while the newest release is not known. */
  version: string | null;
  note: BridgeDownloadNote | null;
};

const packageUrl = (release: BridgeRelease | null, platform: BridgeDownloadPlatform): string | null => {
  switch (platform) {
    case 'windows-x64':
      return release?.installerUrl ?? null;
    case 'linux-x64':
      return release?.linuxX64Url ?? null;
    case 'linux-arm64':
      return release?.linuxArm64Url ?? null;
    default:
      return null;
  }
};

const downloadNote = (
  release: BridgeRelease | null,
  platform: BridgeDownloadPlatform,
  leadsToPackage: boolean,
): BridgeDownloadNote | null => {
  const hasLinux = Boolean(release?.linuxX64Url || release?.linuxArm64Url);
  switch (platform) {
    case 'linux-x64':
    case 'linux-arm64':
      if (leadsToPackage) {
        return 'linux-install';
      }
      // Without an answer nobody knows yet whether there is a package.
      if (!release || packageUrl(release, platform)) {
        return null;
      }
      return hasLinux ? 'linux-missing' : 'windows-only';
    case 'other':
      return hasLinux ? 'windows-and-linux' : 'windows-only';
    default:
      return null;
  }
};

/**
 * Where "Download Bridge" leads: the override when it is a valid https address, else the file of the
 * newest release for this computer (Windows x64, Linux x64 or arm64), else the release page.
 */
export const bridgeDownloadLink = (
  override: unknown,
  release: BridgeRelease | null,
  platform: BridgeDownloadPlatform,
): BridgeDownloadLink => {
  const overridden = bridgeDownloadHref(override);
  const file = packageUrl(release, platform);
  return {
    href: overridden ?? file ?? release?.pageUrl ?? BRIDGE_RELEASES_PAGE_URL,
    version: release?.version ?? null,
    note: downloadNote(release, platform, !overridden && file !== null),
  };
};

/** What `navigator.userAgentData` says about the processor. */
export type CpuHint = { architecture?: string; bitness?: string };

const linuxPlatform = (userAgent: string, cpu: CpuHint | null): BridgeDownloadPlatform => {
  // Chrome puts `x86_64` in the user agent on every Linux, so its processor hint comes first.
  if (cpu?.architecture) {
    if (cpu.bitness !== '64') {
      return 'other';
    }
    if (cpu.architecture === 'arm') {
      return 'linux-arm64';
    }
    return cpu.architecture === 'x86' ? 'linux-x64' : 'other';
  }
  if (/aarch64|arm64/.test(userAgent)) {
    return 'linux-arm64';
  }
  return userAgent.includes('x86_64') ? 'linux-x64' : 'other';
};

/**
 * The computer the download is for. Bridge's own `hello` decides when it is connected. Without it
 * the browser does: it cannot tell Windows ARM, which runs the x64 installer too.
 */
export const bridgePlatform = (
  hello: { os: string; arch: string } | null,
  userAgent: string | null,
  cpu: CpuHint | null = null,
): BridgeDownloadPlatform => {
  if (hello) {
    if (hello.os === 'windows') {
      return hello.arch === 'x86_64' ? 'windows-x64' : 'other';
    }
    if (hello.os === 'linux' && (hello.arch === 'x86_64' || hello.arch === 'aarch64')) {
      return hello.arch === 'x86_64' ? 'linux-x64' : 'linux-arm64';
    }
    return 'other';
  }
  if (!userAgent) {
    return 'unknown';
  }
  if (userAgent.includes('Windows')) {
    return 'windows-x64';
  }
  return userAgent.includes('Linux') && !userAgent.includes('Android') ? linuxPlatform(userAgent, cpu) : 'other';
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
