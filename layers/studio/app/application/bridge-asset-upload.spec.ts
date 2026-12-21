import { describe, expect, it } from 'vitest';

import type { Asset } from '../models/asset.domain';
import type { SourceError } from '../models/bridge/contract.generated';
import { createEmptyHistory } from '../models/history.domain';
import type { Project } from '../models/project.domain';
import { createProjectFileWithSources } from '../test-utils/project-fixtures';
import { offeredAssets, uploadQueue, uploadTrigger } from './bridge-asset-upload';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);

const asset = (id: string, sha256: string | undefined, location: Asset['location']): Asset => ({
  id,
  name: id,
  type: 'image',
  location,
  availability: 'available',
  metadata: sha256 ? { sha256 } : {},
});

const projectWith = (assets: Asset[]): Project => ({
  ...createProjectFileWithSources().project,
  history: createEmptyHistory(),
  assets,
});

const local = (key: string) => ({ kind: 'storageKey', key }) as const;

describe('bridge asset upload', () => {
  it('offers local assets with a digest once per digest', () => {
    const project = projectWith([
      asset('one', A, local('local/1')),
      asset('two', A, local('local/2')),
      asset('three', B, local('local/3')),
      asset('remote', B, { kind: 'remoteUrl', url: 'https://example.com/x.png' }),
      asset('old', undefined, local('local/4')),
      asset('bad', 'XYZ', local('local/5')),
    ]);

    expect(offeredAssets(project)).toEqual([
      { sha256: A, assetId: 'one' },
      { sha256: B, assetId: 'three' },
    ]);
    expect(offeredAssets(null)).toEqual([]);
  });

  it('queues only what Bridge lacks, in offer order', () => {
    const offered = [
      { sha256: A, assetId: 'one' },
      { sha256: B, assetId: 'two' },
    ];

    expect(uploadQueue(offered, [B, 'c'.repeat(64), A])).toEqual(offered);
    expect(uploadQueue(offered, [B])).toEqual([{ sha256: B, assetId: 'two' }]);
    expect(uploadQueue(offered, [])).toEqual([]);
  });

  it('changes the trigger for a new digest or a new asset_missing report only', () => {
    const offered = [{ sha256: A, assetId: 'one' }];
    const missing: SourceError = { sourceId: 's1', assetId: 'one', code: 'asset_missing', message: 'gone' };
    const decode: SourceError = { sourceId: 's2', assetId: 'two', code: 'decode_failed', message: 'bad' };

    const base = uploadTrigger(offered, {});
    expect(uploadTrigger(offered, { s2: decode })).toBe(base);
    expect(uploadTrigger(offered, { s1: missing })).not.toBe(base);
    expect(uploadTrigger([...offered, { sha256: B, assetId: 'two' }], {})).not.toBe(base);
    expect(uploadTrigger([{ sha256: A, assetId: 'other' }], {})).toBe(base);
  });
});
