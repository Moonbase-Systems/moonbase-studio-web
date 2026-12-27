import { afterEach, describe, expect, it } from 'vitest';

import { offeredAssets } from '../../application/bridge-asset-upload';
import type { Asset } from '../../models/asset.domain';
import type { AssetId } from '../../models/ids.domain';
import { createEmptyProject, type Project } from '../../models/project.domain';
import { clearAssetSession, peekAssetBlob } from './asset-session';
import { importLutFile, lutAssets, type LutImportStore, MAX_LUT_FILE_BYTES } from './lut-file';

const CUBE = ['LUT_3D_SIZE 2', '0 0 0', '1 0 0', '0 1 0', '1 1 0', '0 0 1', '1 0 1', '0 1 1', '1 1 1'].join('\n');

const storeOf = (project: Project): LutImportStore => ({
  getProject: () => project,
  addAsset: (draft) => {
    project.assets = [...project.assets, { ...draft, id: `asset-${project.assets.length + 1}` as AssetId } as Asset];
    return { ok: true, value: {} as never };
  },
});

describe('importLutFile', () => {
  afterEach(clearAssetSession);

  const empty = () => createEmptyProject({ id: 'p' as Project['id'], name: 'P', type: 'general' });

  it('adds an asset that Bridge is offered, and holds its bytes', async () => {
    const project = empty();
    const result = await importLutFile(storeOf(project), new File([CUBE], 'Warm.CUBE'));

    expect(result).toEqual({ ok: true, value: 'asset-1' });
    expect(project.assets[0]).toMatchObject({ name: 'Warm.CUBE', type: 'other', availability: 'available' });
    expect(peekAssetBlob('asset-1')).toBeDefined();
    expect(offeredAssets(project)).toEqual([{ sha256: project.assets[0]!.metadata!.sha256, assetId: 'asset-1' }]);
    expect(lutAssets(project)).toHaveLength(1);
  });

  it('gives the same asset for the same file', async () => {
    const project = empty();
    await importLutFile(storeOf(project), new File([CUBE], 'a.cube'));
    const again = await importLutFile(storeOf(project), new File([CUBE], 'copy.cube'));

    expect(again).toEqual({ ok: true, value: 'asset-1' });
    expect(project.assets).toHaveLength(1);
  });

  it('refuses what is not a 3D LUT, and a file too large to be one', async () => {
    const project = empty();
    const oneDimensional = new File(['LUT_1D_SIZE 2\n0 0 0\n1 1 1'], 'a.cube');
    const huge = { size: MAX_LUT_FILE_BYTES + 1, name: 'b.cube' } as File;

    expect(await importLutFile(storeOf(project), oneDimensional)).toEqual({
      ok: false,
      error: { kind: 'invalid-lut' },
    });
    expect(await importLutFile(storeOf(project), huge)).toEqual({ ok: false, error: { kind: 'too-large' } });
    expect(project.assets).toEqual([]);
  });
});
