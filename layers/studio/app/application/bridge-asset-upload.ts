import type { Asset } from '../models/asset.domain';
import type { SourceError } from '../models/bridge/contract.generated';
import type { Project } from '../models/project.domain';

/**
 * Which asset files Bridge needs from this tab.
 *
 * Studio owns the bytes and Bridge keeps a copy named by its SHA-256 (ADR-010). After Bridge
 * gets a document, Studio asks which digests it lacks and sends those files one at a time.
 * Pure functions. The composable performs the requests.
 */

/** One file Studio can offer: the digest and an asset that holds those bytes. */
export type OfferedAsset = { sha256: string; assetId: string };

/** Upload progress shown to the operator. Session state, never part of the document. */
export type BridgeAssetUploadState = {
  /** A check or an upload is running. */
  active: boolean;
  /** Files still to send in the current pass. */
  remaining: number;
  /** Files Bridge refused or that failed to send in the last pass. */
  failed: number;
};

export const createBridgeAssetUploadState = (): BridgeAssetUploadState => ({ active: false, remaining: 0, failed: 0 });

const DIGEST = /^[0-9a-f]{64}$/;

/**
 * Bridge can play this asset: a local file with a SHA-256 digest, which Studio offers and Bridge
 * stores under that name. A `remoteUrl` asset, or a file without a digest, stays in the browser.
 */
export const bridgeCanPlayAsset = (asset: Pick<Asset, 'location' | 'metadata'> | undefined): boolean => {
  const sha256 = asset?.metadata?.sha256;
  return asset?.location.kind === 'storageKey' && typeof sha256 === 'string' && DIGEST.test(sha256);
};

/** Local assets with a digest, one entry per digest, in document order. */
export const offeredAssets = (project: Project | null): OfferedAsset[] => {
  if (!project) {
    return [];
  }
  const seen = new Set<string>();
  const offered: OfferedAsset[] = [];
  for (const asset of project.assets) {
    const sha256 = asset.metadata?.sha256;
    if (!sha256 || !bridgeCanPlayAsset(asset) || seen.has(sha256)) {
      continue;
    }
    seen.add(sha256);
    offered.push({ sha256, assetId: asset.id });
  }
  return offered;
};

/** The offered files Bridge reported missing, in the order Studio offered them. */
export const uploadQueue = (offered: OfferedAsset[], missing: string[]): OfferedAsset[] => {
  const lacking = new Set(missing);
  return offered.filter((item) => lacking.has(item.sha256));
};

/**
 * A key that changes when Bridge may need another file: a new digest in the document, or a new
 * `asset_missing` report (Bridge lost its copy, or the file was not there yet).
 */
export const uploadTrigger = (offered: OfferedAsset[], sourceErrors: Record<string, SourceError>): string => {
  const digests = offered
    .map((item) => item.sha256)
    .sort()
    .join(',');
  const missing = Object.values(sourceErrors)
    .filter((error) => error.code === 'asset_missing')
    .map((error) => `${error.sourceId}:${error.assetId ?? ''}`)
    .sort()
    .join(',');
  return `${digests}|${missing}`;
};
