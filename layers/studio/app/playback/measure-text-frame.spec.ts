import { afterEach, describe, expect, it, vi } from 'vitest';

import { createDefaultTextElementSettings } from '../models/scene-elements/text-element.domain';
import { measureDynamicTextFrame } from './measure-text-frame';

const settings = { ...createDefaultTextElementSettings('Hello'), fontFamily: 'Inter', fontWeight: 700 };

describe('frame of dynamic text', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is measured with the font of the text, and with a sans serif until its file is here', () => {
    const context = { font: '', measureText: () => ({ width: 100 }) };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });

    expect(measureDynamicTextFrame(settings).width).toBe(100 + settings.padding * 2);
    expect(context.font).toBe('normal 700 48px Inter, sans-serif');
  });
});
