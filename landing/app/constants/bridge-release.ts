import type { BridgeRelease } from '../models/bridge-release.domain';
import { BRIDGE_RELEASES_URL } from './links';

export const BRIDGE_RELEASE_STATE_KEY = 'landing-bridge-release';
export const BRIDGE_RELEASE_TIMEOUT_MS = 4000;

const VERSION = '0.3.0';
const TAG = `v${VERSION}`;
const INSTALLER = `moonbase-bridge-${VERSION}-windows-x64-setup.exe`;
const ARCHIVE = `moonbase-bridge-${VERSION}-windows-x64.zip`;

/* Shown when the GitHub API does not answer, at build time and in the browser. */
export const BRIDGE_RELEASE_FALLBACK: BridgeRelease = {
  version: VERSION,
  tag: TAG,
  url: `${BRIDGE_RELEASES_URL}/tag/${TAG}`,
  assets: [
    {
      os: 'windows',
      arch: 'x64',
      kind: 'installer',
      fileName: INSTALLER,
      url: `${BRIDGE_RELEASES_URL}/download/${TAG}/${INSTALLER}`,
    },
    {
      os: 'windows',
      arch: 'x64',
      kind: 'archive',
      fileName: ARCHIVE,
      url: `${BRIDGE_RELEASES_URL}/download/${TAG}/${ARCHIVE}`,
    },
  ],
};
