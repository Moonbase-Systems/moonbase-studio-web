import { describe, expect, it } from 'vitest';

import type { DirectorModule, SourceError } from '../models/bridge/contract.generated';
import { browserSourceNote } from './bridge-browser-source';
import { browserPackageView } from './director-modules-view';

const error = (code: string, message = 'm'): SourceError => ({ sourceId: 'source-1', code, message }) as SourceError;

const engine = (patch: Partial<DirectorModule>) =>
  browserPackageView(true, true, [
    { id: 'browser', version: '1', state: 'missing', sizeBytes: 339_832_832, signals: [], ...patch },
  ]);

const ready = {
  sessionUsable: true,
  drawsBrowserSources: true,
  playsBrowserAudio: true,
  onLinux: false,
  engine: null,
};

describe('browserSourceNote', () => {
  it('says nothing when all is well', () => {
    expect(browserSourceNote(ready)).toBeNull();
  });

  it('says that this Bridge does not show pages when the feature is missing', () => {
    expect(browserSourceNote({ ...ready, drawsBrowserSources: false })).toBe('noFeature');
  });

  it('says that the page cannot be opened on page_failed', () => {
    expect(browserSourceNote({ ...ready, error: error('page_failed') })).toBe('pageFailed');
  });

  it('says that the page stopped on browser_crashed', () => {
    expect(browserSourceNote({ ...ready, error: error('browser_crashed') })).toBe('crashed');
  });

  it('says what a page lacks on Program when Bridge has no browser_audio', () => {
    expect(browserSourceNote({ ...ready, playsBrowserAudio: false })).toBe('noAudio');
    expect(browserSourceNote({ ...ready, playsBrowserAudio: false, onLinux: true })).toBe('limitsLinux');
  });

  it('asks for the engine before it says that Bridge shows no pages', () => {
    const linux = { ...ready, onLinux: true, drawsBrowserSources: false, playsBrowserAudio: false };
    expect(browserSourceNote({ ...linux, engine: engine({ state: 'missing' }) })).toBe('engineMissing');
    expect(browserSourceNote({ ...linux, engine: engine({ state: 'downloading', progress: 0.4 }) })).toBe(
      'engineDownloading',
    );
    expect(browserSourceNote({ ...linux, engine: engine({ state: 'downloading', progress: 1 }) })).toBe(
      'engineUnpacking',
    );
  });

  it('takes a ready engine for the feature, which only the next hello names', () => {
    expect(
      browserSourceNote({
        ...ready,
        onLinux: true,
        drawsBrowserSources: false,
        playsBrowserAudio: false,
        engine: engine({ state: 'ready' }),
      }),
    ).toBe('limitsLinux');
  });

  it('says that the engine does not work although Bridge has the feature', () => {
    const failed = engine({ state: 'failed', error: { code: 'load_failed', message: 'x' } });
    expect(browserSourceNote({ ...ready, onLinux: true, engine: failed, error: error('page_failed') })).toBe(
      'engineFailed',
    );
  });

  it('shows the error before the sound note', () => {
    expect(browserSourceNote({ ...ready, playsBrowserAudio: false, error: error('page_failed') })).toBe('pageFailed');
  });

  it('shows the missing feature before the others', () => {
    expect(
      browserSourceNote({
        ...ready,
        drawsBrowserSources: false,
        playsBrowserAudio: false,
        error: error('page_failed'),
      }),
    ).toBe('noFeature');
  });

  it('ignores unknown codes', () => {
    expect(browserSourceNote({ ...ready, error: error('device_lost') })).toBeNull();
  });

  it('shows no note without a usable session', () => {
    const idle = { ...ready, sessionUsable: false };
    expect(browserSourceNote({ ...idle, drawsBrowserSources: false })).toBeNull();
    expect(browserSourceNote({ ...idle, error: error('page_failed') })).toBeNull();
    expect(browserSourceNote({ ...idle, engine: engine({ state: 'missing' }) })).toBeNull();
    expect(browserSourceNote({ ...idle, playsBrowserAudio: false })).toBeNull();
  });
});
