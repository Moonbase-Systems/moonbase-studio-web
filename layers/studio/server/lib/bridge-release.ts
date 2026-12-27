import { BRIDGE_REPO, type BridgeRelease } from '../../app/models/bridge-release.domain';

const TAG_PATTERN = /^v(\d+)\.(\d+)\.(\d+)$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Reads GitHub's `releases/latest` answer. It is untrusted data: nothing from it reaches a link
 * except the version, and every address is built here and compared with what GitHub sent.
 */
export const parseLatestRelease = (json: unknown): BridgeRelease | null => {
  if (!isRecord(json) || json.draft === true || json.prerelease === true) {
    return null;
  }
  const tag = typeof json.tag_name === 'string' ? TAG_PATTERN.exec(json.tag_name) : null;
  if (!tag) {
    return null;
  }
  const parts = [Number(tag[1]), Number(tag[2]), Number(tag[3])];
  if (!parts.every((part) => Number.isSafeInteger(part))) {
    return null;
  }
  const version = parts.join('.');
  if (`v${version}` !== json.tag_name) {
    // Leading zeros (v01.2.3) would make a different tag than the one we link to.
    return null;
  }

  const releaseUrl = `https://github.com/${BRIDGE_REPO}/releases`;
  const assets = Array.isArray(json.assets) ? (json.assets as unknown[]) : [];
  /** The address of the file, only when GitHub names it with exactly the address built here. */
  const assetUrl = (suffix: string): string | null => {
    const name = `moonbase-bridge-${version}-${suffix}`;
    const url = `${releaseUrl}/download/v${version}/${name}`;
    const listed = assets.some((asset) => isRecord(asset) && asset.name === name && asset.browser_download_url === url);
    return listed ? url : null;
  };

  return {
    version,
    pageUrl: `${releaseUrl}/tag/v${version}`,
    installerUrl: assetUrl('windows-x64-setup.exe'),
    linuxX64Url: assetUrl('linux-x64.tar.gz'),
    linuxArm64Url: assetUrl('linux-arm64.tar.gz'),
  };
};

export type BridgeReleaseCacheOptions = {
  /** Asks GitHub. May reject or answer anything. */
  fetchLatest: () => Promise<unknown>;
  now: () => number;
  /** How long a good answer is fresh. */
  ttlMs?: number;
  /** How long after a failure nobody asks GitHub again. */
  retryMs?: number;
  /** Called once per failure, with no data from the answer. */
  onError?: (reason: string) => void;
};

/**
 * Remembers the newest release. At most one request to GitHub is in flight. An old good answer is
 * handed out at once while a new one is fetched, so no visitor waits on GitHub after the first.
 * `get` never rejects.
 */
export const createBridgeReleaseCache = ({
  fetchLatest,
  now,
  ttlMs = 3_600_000,
  retryMs = 300_000,
  onError,
}: BridgeReleaseCacheOptions) => {
  let value: BridgeRelease | null = null;
  let fetchedAt = 0;
  let blockedUntil = 0;
  let inFlight: Promise<void> | null = null;

  // The first await keeps `inFlight` set before the body can finish, even if fetchLatest throws at once.
  const refresh = (): Promise<void> => {
    inFlight ??= (async () => {
      try {
        const release = parseLatestRelease(await Promise.resolve().then(fetchLatest));
        if (release === null) {
          throw new Error('unexpected answer');
        }
        value = release;
        fetchedAt = now();
      } catch (error) {
        blockedUntil = now() + retryMs;
        try {
          onError?.(error instanceof Error ? error.message : 'request failed');
        } catch {
          // A broken logger must not break the answer.
        }
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  };

  const get = async (): Promise<BridgeRelease | null> => {
    const current = now();
    if (value !== null && current - fetchedAt < ttlMs) {
      return value;
    }
    if (inFlight === null && current < blockedUntil) {
      return value;
    }
    const pending = refresh();
    if (value !== null) {
      return value;
    }
    await pending;
    return value;
  };

  return { get };
};
