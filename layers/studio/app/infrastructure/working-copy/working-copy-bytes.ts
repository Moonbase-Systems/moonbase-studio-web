import { WORKING_COPY_BYTES_ID } from '../../application/working-copy';
import type { Project } from '../../models/project.domain';
import type { AssetByteStore } from '../assets/asset-byte-store';
import { peekAssetBlob, peekAssetMimeType } from '../assets/asset-session';
import { hydrateProjectAssets } from '../assets/project-asset-sync';

/**
 * Asset bytes of the working copy, kept apart from saved projects.
 *
 * `written` remembers which blob went under which key, so an edit does not rewrite every video.
 * Keys the document no longer uses are dropped from the working-copy namespace only.
 */
export async function syncWorkingCopyBytes(
  byteStore: AssetByteStore,
  project: Project,
  written: Map<string, Blob>,
): Promise<void> {
  const keep = new Set<string>();
  for (const asset of project.assets) {
    if (asset.location.kind !== 'storageKey') {
      continue;
    }
    const key = asset.location.key;
    keep.add(key);
    const blob = peekAssetBlob(asset.id);
    if (!blob || written.get(key) === blob) {
      continue;
    }
    await byteStore.put({
      projectId: WORKING_COPY_BYTES_ID,
      key,
      mimeType: peekAssetMimeType(asset.id) || blob.type || 'application/octet-stream',
      bytes: blob,
    });
    written.set(key, blob);
  }
  for (const record of await byteStore.list(WORKING_COPY_BYTES_ID)) {
    if (!keep.has(record.key)) {
      await byteStore.remove(WORKING_COPY_BYTES_ID, record.key);
      written.delete(record.key);
    }
  }
}

/** Puts the working copy's bytes back into the asset session after a reload. */
export async function hydrateWorkingCopyAssets(byteStore: AssetByteStore, project: Project): Promise<void> {
  await hydrateProjectAssets(byteStore, { ...project, id: WORKING_COPY_BYTES_ID });
}
