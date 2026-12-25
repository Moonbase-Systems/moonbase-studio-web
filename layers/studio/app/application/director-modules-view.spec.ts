import { describe, expect, it } from 'vitest';

import type { DirectorModule } from '../models/bridge/contract.generated';
import { browserPackageView, faceAnalysisReady, facePackageView } from './director-modules-view';

const face = (patch: Partial<DirectorModule> = {}): DirectorModule => ({
  id: 'face',
  version: '1.0.0',
  state: 'missing',
  sizeBytes: 12_679_793,
  signals: [],
  ...patch,
});

describe('facePackageView', () => {
  it('is offline without a connection and unavailable without the feature', () => {
    expect(facePackageView(false, true, [face()]).status).toBe('offline');
    expect(facePackageView(true, false, [face()]).status).toBe('unavailable');
  });

  it('waits for the first state', () => {
    expect(facePackageView(true, true, null).status).toBe('waiting');
    expect(facePackageView(true, true, []).status).toBe('waiting');
    expect(facePackageView(true, true, [face({ id: 'voice' })]).status).toBe('waiting');
  });

  it('offers the download when the package is missing', () => {
    expect(facePackageView(true, true, [face()])).toEqual({
      status: 'missing',
      percent: null,
      sizeBytes: 12_679_793,
      errorKey: null,
      canInstall: true,
    });
  });

  it('shows the percent while downloading and does not offer a second download', () => {
    const view = facePackageView(true, true, [face({ state: 'downloading', progress: 0.424 })]);
    expect(view).toMatchObject({ status: 'downloading', percent: 42, canInstall: false });
    expect(facePackageView(true, true, [face({ state: 'downloading', progress: 3 })]).percent).toBe(100);
    expect(facePackageView(true, true, [face({ state: 'downloading' })]).percent).toBe(0);
  });

  it('is ready with the analysis only when Bridge lists face_visible', () => {
    expect(facePackageView(true, true, [face({ state: 'ready' })])).toMatchObject({
      status: 'ready-no-analysis',
      canInstall: false,
    });
    expect(facePackageView(true, true, [face({ state: 'ready', signals: ['face_visible'] })]).status).toBe('ready');
  });

  it('maps the error codes and offers a retry', () => {
    const failed = (code: string) =>
      facePackageView(true, true, [face({ state: 'failed', error: { code, message: 'x' } })]);
    expect(failed('network')).toMatchObject({ status: 'failed', errorKey: 'network', canInstall: true });
    expect(failed('checksum_mismatch').errorKey).toBe('checksumMismatch');
    expect(failed('disk').errorKey).toBe('disk');
    expect(failed('archive').errorKey).toBe('archive');
    expect(failed('load_failed').errorKey).toBe('loadFailed');
    expect(failed('model_failed').errorKey).toBe('modelFailed');
    expect(failed('internal').errorKey).toBe('unknown');
    expect(failed('something_new').errorKey).toBe('unknown');
  });

  it('offers the download only when missing or failed', () => {
    const states = ['missing', 'downloading', 'ready', 'failed'] as const;
    expect(states.map((state) => facePackageView(true, true, [face({ state })]).canInstall)).toEqual([
      true,
      false,
      false,
      true,
    ]);
  });
});

describe('browserPackageView', () => {
  const engine = (patch: Partial<DirectorModule> = {}) =>
    face({ id: 'browser', version: '158.0.7', sizeBytes: 339_832_832, ...patch });

  it('is absent where Bridge does not offer the engine', () => {
    expect(browserPackageView(false, true, [engine()])).toBeNull();
    expect(browserPackageView(true, false, [engine()])).toBeNull();
    expect(browserPackageView(true, true, null)).toBeNull();
    expect(browserPackageView(true, true, [face()])).toBeNull();
  });

  it('reads its own entry and needs no signal to be ready', () => {
    expect(browserPackageView(true, true, [face({ state: 'ready' }), engine()])).toEqual({
      status: 'missing',
      percent: null,
      sizeBytes: 339_832_832,
      errorKey: null,
      canInstall: true,
    });
    expect(browserPackageView(true, true, [engine({ state: 'ready' })])?.status).toBe('ready');
  });
});

describe('faceAnalysisReady', () => {
  it('needs a ready package that sends face_visible', () => {
    expect(faceAnalysisReady(null)).toBe(false);
    expect(faceAnalysisReady([face({ state: 'ready' })])).toBe(false);
    expect(faceAnalysisReady([face({ state: 'ready', signals: ['face_visible'] })])).toBe(true);
    expect(faceAnalysisReady([face({ state: 'failed', signals: ['face_visible'] })])).toBe(false);
  });
});
