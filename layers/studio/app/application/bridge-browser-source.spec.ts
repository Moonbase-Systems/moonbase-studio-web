import { describe, expect, it } from 'vitest';

import type { SourceError } from '../models/bridge/contract.generated';
import { browserSourceNote } from './bridge-browser-source';

const error = (code: string, message = 'm'): SourceError => ({ sourceId: 'source-1', code, message }) as SourceError;

const ready = { sessionUsable: true, drawsBrowserSources: true, playsBrowserAudio: true, pageAudio: false };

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

  it('says that the page has no sound when sound is on and Bridge lacks browser_audio', () => {
    expect(browserSourceNote({ ...ready, playsBrowserAudio: false, pageAudio: true })).toBe('noAudio');
  });

  it('keeps quiet about sound when it is off or Bridge has browser_audio', () => {
    expect(browserSourceNote({ ...ready, playsBrowserAudio: false, pageAudio: false })).toBeNull();
    expect(browserSourceNote({ ...ready, pageAudio: true })).toBeNull();
  });

  it('shows the error before the sound note', () => {
    expect(
      browserSourceNote({ ...ready, playsBrowserAudio: false, pageAudio: true, error: error('page_failed') }),
    ).toBe('pageFailed');
  });

  it('shows the missing feature before the others', () => {
    expect(
      browserSourceNote({
        ...ready,
        drawsBrowserSources: false,
        playsBrowserAudio: false,
        pageAudio: true,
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
    expect(browserSourceNote({ ...idle, playsBrowserAudio: false, pageAudio: true })).toBeNull();
  });
});
