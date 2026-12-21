import { defineEventHandler, setResponseHeader } from 'h3';

import { BRIDGE_LATEST_RELEASE_API_URL, type BridgeReleaseResponse } from '../../app/models/bridge-release.domain';
import { createBridgeReleaseCache } from '../lib/bridge-release';

/** Longer than the browser's wait would be a reason to hang the page. GitHub is not worth it. */
const GITHUB_TIMEOUT_MS = 3000;

/**
 * The only request the Studio server makes to an outside service. Nothing about the visitor goes
 * to GitHub: no cookies, no forwarded headers, no token, a generic User-Agent.
 */
const cache = createBridgeReleaseCache({
  fetchLatest: () =>
    $fetch<unknown>(BRIDGE_LATEST_RELEASE_API_URL, {
      timeout: GITHUB_TIMEOUT_MS,
      retry: 0,
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'moonbase-studio-web',
      },
    }),
  now: Date.now,
  onError: (reason) => console.warn(`[bridge-release] GitHub release lookup failed: ${reason}`),
});

export default defineEventHandler(async (event): Promise<BridgeReleaseResponse> => {
  const release = await cache.get();
  // Without an answer the browser asks again sooner.
  setResponseHeader(event, 'cache-control', `public, max-age=${release ? 600 : 60}`);
  return { release };
});
