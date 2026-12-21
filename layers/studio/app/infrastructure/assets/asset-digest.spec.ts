import { describe, expect, it } from 'vitest';

import { createEmptyHistory } from '../../models/history.domain';
import type { Project } from '../../models/project.domain';
import { createProjectFileWithSources } from '../../test-utils/project-fixtures';
import { sha256Hex, withAssetDigests } from './asset-digest';

const ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

const project = (): Project => ({ ...createProjectFileWithSources().project, history: createEmptyHistory() });

describe('asset digests', () => {
  it('hashes bytes as lowercase hex', async () => {
    expect(await sha256Hex(new Blob(['abc']))).toBe(ABC);
  });

  it('adds the digest to local assets whose bytes are held', async () => {
    const before = project();
    const assetId = before.assets[0]!.id;

    const after = await withAssetDigests(before, (id) => (id === assetId ? new Blob(['abc']) : undefined));

    expect(after.assets[0]!.metadata?.sha256).toBe(ABC);
    expect(after.assets[0]!.metadata?.mimeType).toBe(before.assets[0]!.metadata?.mimeType);
    expect(before.assets[0]!.metadata?.sha256).toBeUndefined();
  });

  it('returns the same project when nothing is missing', async () => {
    const before = project();
    expect(await withAssetDigests(before, () => undefined)).toBe(before);
  });
});
