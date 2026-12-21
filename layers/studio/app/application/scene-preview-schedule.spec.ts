import { describe, expect, it } from 'vitest';

import { scenePreviewStep } from './scene-preview-schedule';

const base = { wanted: 's-anna' as string | null, sent: null, sentAt: null, changedAt: 10_000, now: 10_300 };

describe('scenePreviewStep', () => {
  it('waits until the wanted scene held for 300 ms', () => {
    expect(scenePreviewStep({ ...base, now: 10_000 })).toEqual({ kind: 'wait', ms: 300 });
    expect(scenePreviewStep({ ...base, now: 10_299 })).toEqual({ kind: 'wait', ms: 1 });
    expect(scenePreviewStep(base)).toEqual({ kind: 'send' });
  });

  it('keeps a second between two commands', () => {
    const sent = { ...base, sent: 's-marek', sentAt: 9800 };
    expect(scenePreviewStep(sent)).toEqual({ kind: 'wait', ms: 500 });
    expect(scenePreviewStep({ ...sent, now: 10_800 })).toEqual({ kind: 'send' });
  });

  it('takes the longer of the two waits', () => {
    expect(scenePreviewStep({ ...base, sent: 's-marek', sentAt: 9100, now: 10_000 })).toEqual({
      kind: 'wait',
      ms: 300,
    });
  });

  it('never repeats the value Bridge has', () => {
    expect(scenePreviewStep({ ...base, sent: 's-anna' })).toEqual({ kind: 'none' });
    expect(scenePreviewStep({ ...base, wanted: null })).toEqual({ kind: 'none' });
  });

  it('sends "no preview" when what Bridge has is not known', () => {
    expect(scenePreviewStep({ ...base, wanted: null, sent: undefined })).toEqual({ kind: 'send' });
  });

  it('turns the preview off with the same timing', () => {
    expect(scenePreviewStep({ ...base, wanted: null, sent: 's-anna', sentAt: 9000 })).toEqual({ kind: 'send' });
  });
});
