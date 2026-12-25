import { shallowRef } from 'vue';

import type { CpuHint } from '../application/bridge-download';
import {
  BRIDGE_RELEASE_ENDPOINT,
  type BridgeRelease,
  type BridgeReleaseResponse,
  readBridgeRelease,
} from '../models/bridge-release.domain';

/** Longer than the server waits for GitHub (3 s), so a slow answer still arrives. */
const LOAD_TIMEOUT_MS = 8000;

// Module state, not Pinia: one answer per page load, shared by every button.
// Written only in the browser: on the server this module is shared by all requests.
const release = shallowRef<BridgeRelease | null>(null);
let loading: Promise<void> | null = null;

type NavigatorWithCpu = {
  userAgentData?: { getHighEntropyValues?: (hints: string[]) => Promise<CpuHint> };
};

/** The processor of this computer, `null` in a browser that does not say (all but Chromium). */
export const readCpuHint = async (browser: unknown): Promise<CpuHint | null> => {
  try {
    const data = (browser as NavigatorWithCpu | undefined)?.userAgentData;
    return (await data?.getHighEntropyValues?.(['architecture', 'bitness'])) ?? null;
  } catch {
    return null;
  }
};

/**
 * The newest Bridge release, from Studio's own server (`/bridge-release.json`), never from the
 * browser to GitHub. `release` stays `null` until it arrives, and when it never does.
 * Plain `$fetch`, not `useApi`: this is not the backend API, and a failure must not log anyone out
 * or raise an error page.
 */
export const useBridgeRelease = () => {
  const load = (): Promise<void> => {
    if (import.meta.server) {
      return Promise.resolve();
    }
    loading ??= (async () => {
      try {
        const response = await $fetch<BridgeReleaseResponse>(BRIDGE_RELEASE_ENDPOINT, { timeout: LOAD_TIMEOUT_MS });
        release.value = readBridgeRelease(response?.release);
      } catch {
        release.value = null;
      }
    })();
    return loading;
  };

  return { release, load };
};
