import { describe, expect, it } from 'vitest';

import type { DirectorModule } from '../models/bridge/contract.generated';
import { browserPackageView } from './director-modules-view';
import { packageStateView } from './director-tab-view';

const engine = (patch: Partial<DirectorModule> = {}): DirectorModule => ({
  id: 'browser',
  version: '158.0.7',
  state: 'missing',
  sizeBytes: 339_832_832,
  signals: [],
  ...patch,
});
const view = (patch: Partial<DirectorModule> = {}) => browserPackageView(true, true, [engine(patch)])!;

describe('packageStateView', () => {
  it('has no state text when failed: the error line says it', () => {
    expect(packageStateView(view({ state: 'failed' }))).toEqual({ key: null, sentence: false });
  });

  it('uses a sentence where there is no short label', () => {
    for (const status of ['offline', 'unavailable', 'waiting'] as const) {
      expect(packageStateView({ ...view(), status })).toEqual({ key: status, sentence: true });
    }
  });

  it('uses a short label for missing, downloading and ready', () => {
    expect(packageStateView(view())).toEqual({ key: 'missing', sentence: false });
    expect(packageStateView(view({ state: 'downloading', progress: 0.42 }))).toEqual({
      key: 'downloading',
      sentence: false,
    });
    expect(packageStateView(view({ state: 'ready' }))).toEqual({ key: 'ready', sentence: false });
  });

  it('says that the files are unpacked after the last byte', () => {
    expect(packageStateView(view({ state: 'downloading', progress: 1 }))).toEqual({
      key: 'unpacking',
      sentence: false,
    });
  });
});
