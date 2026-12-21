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
};

export type BridgeReleaseResponse = { release: BridgeRelease | null };
