import { beforeEach, describe, expect, it } from 'vitest';

import { WORKING_COPY_BYTES_ID } from '../../application/working-copy';
import { createEmptyProject } from '../../models/project.domain';
import { createMemoryAssetByteStore } from '../assets/asset-byte-store';
import { clearAssetSession, holdAssetBlob } from '../assets/asset-session';
import { syncWorkingCopyBytes } from './working-copy-bytes';

const project = (keys: string[]) => {
  const base = createEmptyProject({ id: 'p1', name: 'Show', type: 'general' });
  return {
    ...base,
    assets: keys.map((key) => ({
      id: `a-${key}`,
      name: key,
      type: 'image',
      location: { kind: 'storageKey', key },
      availability: 'available',
      metadata: {},
    })),
  } as unknown as typeof base;
};

describe('working copy bytes', () => {
  beforeEach(() => clearAssetSession());

  it('writes new bytes once and drops keys the document no longer uses', async () => {
    const store = createMemoryAssetByteStore();
    const written = new Map<string, Blob>();
    holdAssetBlob('a-logo', new Blob(['logo'], { type: 'image/png' }));
    holdAssetBlob('a-bg', new Blob(['bg'], { type: 'image/png' }));

    await syncWorkingCopyBytes(store, project(['logo', 'bg']), written);
    expect((await store.list(WORKING_COPY_BYTES_ID)).map((r) => r.key).sort()).toEqual(['bg', 'logo']);
    expect(await store.list('p1')).toEqual([]);

    const putCount = written.size;
    await syncWorkingCopyBytes(store, project(['logo']), written);
    expect((await store.list(WORKING_COPY_BYTES_ID)).map((r) => r.key)).toEqual(['logo']);
    expect(written.size).toBe(putCount - 1);
  });
});
