/** A `.cube` file the operator picks becomes an asset of type `other`, like any other file. */
import type { AssetDraft } from '../../application/commands/asset-commands';
import type { StudioResult } from '../../application/errors';
import type { StudioSession } from '../../application/session';
import type { Asset } from '../../models/asset.domain';
import { parseCubeLut } from '../../models/effects/cube-lut';
import type { AssetId } from '../../models/ids.domain';
import type { Project } from '../../models/project.domain';
import { portErr, portOk, type PortResult } from '../../ports/result';
import { sha256Hex } from './asset-digest';
import { holdAssetBlob } from './asset-session';

/** A table of 65³ points is about 8 MB of text. */
export const MAX_LUT_FILE_BYTES = 32 * 1024 * 1024;

export type LutImportError =
  | { kind: 'too-large' }
  /** Not a 3D LUT by the rules of `parseCubeLut`, or a file that cannot be read. */
  | { kind: 'invalid-lut' }
  /** The project did not take the asset. */
  | { kind: 'not-added' };

export type LutImportStore = {
  getProject: () => Project | null | undefined;
  addAsset: (draft: AssetDraft) => StudioResult<StudioSession>;
};

/** The LUT files of a project. */
export const lutAssets = (project: Pick<Project, 'assets'> | null | undefined): Asset[] =>
  (project?.assets ?? []).filter((asset) => asset.type === 'other' && /\.cube$/i.test(asset.name));

/** The asset keeps the end of a long name, so it stays a `.cube`. */
const assetName = (fileName: string): string => (fileName.length > 256 ? fileName.slice(-256) : fileName);

/**
 * Checks the file, adds it to the project and holds its bytes. The same file picked again gives
 * the asset the project already has.
 */
export async function importLutFile(store: LutImportStore, file: File): Promise<PortResult<AssetId, LutImportError>> {
  if (file.size > MAX_LUT_FILE_BYTES) {
    return portErr({ kind: 'too-large' });
  }
  let sha256: string;
  try {
    if (!parseCubeLut(await file.text())) {
      return portErr({ kind: 'invalid-lut' });
    }
    sha256 = await sha256Hex(file);
  } catch {
    return portErr({ kind: 'invalid-lut' });
  }

  const before = store.getProject()?.assets ?? [];
  const existing = lutAssets({ assets: before }).find((asset) => asset.metadata?.sha256 === sha256);
  if (existing) {
    holdAssetBlob(existing.id, file, 'text/plain');
    return portOk(existing.id);
  }

  const added = store.addAsset({
    name: assetName(file.name),
    type: 'other',
    location: { kind: 'storageKey', key: `local/${crypto.randomUUID()}` },
    availability: 'available',
    metadata: { mimeType: 'text/plain', byteSize: file.size, sha256 },
  });
  const ids = new Set(before.map((asset) => asset.id));
  const asset = added.ok ? store.getProject()?.assets.find((item) => !ids.has(item.id)) : undefined;
  if (!asset) {
    return portErr({ kind: 'not-added' });
  }
  holdAssetBlob(asset.id, file, 'text/plain');
  return portOk(asset.id);
}
