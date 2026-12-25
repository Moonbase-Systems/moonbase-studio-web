/** Shared by the Studio server route and the browser. No Vue or Nuxt imports here. */
export const BRIDGE_REPO = 'Moonbase-Systems/moonbase-bridge';
export const BRIDGE_RELEASES_PAGE_URL = `https://github.com/${BRIDGE_REPO}/releases/latest`;
export const BRIDGE_LATEST_RELEASE_API_URL = `https://api.github.com/repos/${BRIDGE_REPO}/releases/latest`;
export const BRIDGE_RELEASE_ENDPOINT = '/bridge-release.json';

/** The newest published Bridge release, already checked by the server. */
export type BridgeRelease = {
  /** `major.minor.patch`, from the tag `vX.Y.Z`. */
  version: string;
  /** The release page on GitHub, built from the version. */
  pageUrl: string;
  /** The Windows x64 installer, `null` when the release has none. */
  installerUrl: string | null;
  /** The Linux package of each architecture, `null` when the release has none. */
  linuxX64Url: string | null;
  linuxArm64Url: string | null;
};

export type BridgeReleaseResponse = { release: BridgeRelease | null };

const GITHUB_PREFIX = `https://github.com/${BRIDGE_REPO}/releases/`;

const isOwnAsset = (url: unknown): url is string | null =>
  url === null || (typeof url === 'string' && url.startsWith(GITHUB_PREFIX));

/** The browser checks the server's answer again: only this repository's GitHub addresses become links. */
export const readBridgeRelease = (value: unknown): BridgeRelease | null => {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const { version, pageUrl, installerUrl } = record;
  // An answer from before the Linux packages has no such fields.
  const { linuxX64Url = null, linuxArm64Url = null } = record;
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    return null;
  }
  if (typeof pageUrl !== 'string' || !pageUrl.startsWith(GITHUB_PREFIX)) {
    return null;
  }
  if (!isOwnAsset(installerUrl) || !isOwnAsset(linuxX64Url) || !isOwnAsset(linuxArm64Url)) {
    return null;
  }
  return { version, pageUrl, installerUrl, linuxX64Url, linuxArm64Url };
};
