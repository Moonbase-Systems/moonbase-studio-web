import { BRIDGE_RELEASE_TIMEOUT_MS } from '../constants/bridge-release';
import { BRIDGE_LATEST_RELEASE_API_URL, BRIDGE_RELEASES_URL, BRIDGE_REPOSITORY_URL } from '../constants/links';
import type {
  BridgeArch,
  BridgeAsset,
  BridgeAssetKind,
  BridgeOs,
  BridgeRelease,
} from '../models/bridge-release.domain';

/* The order of the buttons; the first one is the default download. */
const OS_ORDER: BridgeOs[] = ['windows', 'macos', 'linux'];
const ARCH_ORDER: BridgeArch[] = ['x64', 'arm64'];
const KIND_ORDER: BridgeAssetKind[] = ['installer', 'archive', 'tarball'];

const TAG_PATTERN = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)$/;
/* The part after `moonbase-bridge-<version>-`. Checksums and `-dev` builds do not match. */
const TARGET_PATTERN = /^(windows|macos|linux)-(x64|arm64)(-setup\.exe|\.dmg|\.AppImage|\.zip|\.tar\.gz)$/;
/* One label per extension family; any other match is an installer. */
const ARCHIVE_KINDS: Partial<Record<string, BridgeAssetKind>> = { '.zip': 'archive', '.tar.gz': 'tarball' };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/* Checked after normalising, so `..` cannot leave the repository. */
const repositoryUrl = (value: unknown): string | null => {
  if (typeof value !== 'string' || !URL.canParse(value)) return null;
  const { href } = new URL(value);
  return href.startsWith(`${BRIDGE_REPOSITORY_URL}/`) ? href : null;
};

const parseAsset = (value: unknown, version: string): BridgeAsset | null => {
  if (!isRecord(value) || typeof value.name !== 'string') return null;
  const prefix = `moonbase-bridge-${version}-`;
  const match = value.name.startsWith(prefix) ? TARGET_PATTERN.exec(value.name.slice(prefix.length)) : null;
  const url = repositoryUrl(value.browser_download_url);
  if (!match || !url) return null;
  return {
    os: match[1] as BridgeOs,
    arch: match[2] as BridgeArch,
    kind: ARCHIVE_KINDS[match[3]!] ?? 'installer',
    fileName: value.name,
    url,
  };
};

const compareAssets = (a: BridgeAsset, b: BridgeAsset) =>
  OS_ORDER.indexOf(a.os) - OS_ORDER.indexOf(b.os) ||
  ARCH_ORDER.indexOf(a.arch) - ARCH_ORDER.indexOf(b.arch) ||
  KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);

/** A release from the GitHub API, or `null` when it has no usable tag or no file the site knows. */
export const parseBridgeRelease = (payload: unknown): BridgeRelease | null => {
  if (!isRecord(payload) || typeof payload.tag_name !== 'string' || !Array.isArray(payload.assets)) return null;
  const tag = payload.tag_name;
  const version = TAG_PATTERN.exec(tag)?.[1];
  if (!version) return null;
  const assets = payload.assets
    .map((asset: unknown) => parseAsset(asset, version))
    .filter((asset) => asset !== null)
    .sort(compareAssets);
  if (!assets.length) return null;
  return { version, tag, url: repositoryUrl(payload.html_url) ?? `${BRIDGE_RELEASES_URL}/tag/${tag}`, assets };
};

/** The latest release, or `current` on any failure: no network, rate limit, timeout or an unexpected answer. */
export const loadLatestBridgeRelease = async (
  current: BridgeRelease,
  request: typeof fetch = fetch,
): Promise<BridgeRelease> => {
  try {
    const response = await request(BRIDGE_LATEST_RELEASE_API_URL, {
      signal: AbortSignal.timeout(BRIDGE_RELEASE_TIMEOUT_MS),
    });
    if (!response.ok) return current;
    return parseBridgeRelease(await response.json()) ?? current;
  } catch {
    return current;
  }
};
