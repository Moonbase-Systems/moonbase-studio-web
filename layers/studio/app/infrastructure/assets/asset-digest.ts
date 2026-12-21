import type { Project } from '../../models/project.domain';
import { peekAssetBlob } from './asset-session';

/** Lowercase hex SHA-256 of the bytes. Bridge names its copy of the file by it. */
export async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Adds `metadata.sha256` to local assets that lack it and whose bytes this session holds.
 *
 * Documents saved before the digest existed get it on open. Returns the same project when
 * nothing changed.
 */
export async function withAssetDigests(
  project: Project,
  blobFor: (assetId: string) => Blob | undefined = peekAssetBlob,
): Promise<Project> {
  let changed = false;
  const assets = await Promise.all(
    project.assets.map(async (asset) => {
      if (asset.location.kind !== 'storageKey' || asset.metadata?.sha256) {
        return asset;
      }
      const blob = blobFor(asset.id);
      if (!blob) {
        return asset;
      }
      changed = true;
      return { ...asset, metadata: { ...asset.metadata, sha256: await sha256Hex(blob) } };
    }),
  );
  return changed ? { ...project, assets } : project;
}
