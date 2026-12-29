import { describe, expect, it } from 'vitest';

import { parseHexColor } from '../models/effects/effect-math';
import { contrast, textPreviewGround } from './text-preview-ground';

const ground = (color: string, backgroundColor: string | null = null, backgroundOpacity = 0) =>
  textPreviewGround({ color, backgroundColor, backgroundOpacity });

/** The surfaces of the two themes, as the design tokens have them. */
const SURFACE = { dark: parseHexColor('#050004')!, light: parseHexColor('#f7f5f6')! };

describe('ground of the text preview', () => {
  it('is dark under light text and light under dark text', () => {
    expect(ground('#ffffff')).toBe('dark');
    expect(ground('#000000')).toBe('light');
    expect(ground('#22ff86')).toBe('dark');
    expect(ground('#16202e')).toBe('light');
  });

  it('is dark under 50 % grey and changes just below it', () => {
    expect(ground('#808080')).toBe('dark');
    expect(ground('#767676')).toBe('dark');
    expect(ground('#757575')).toBe('light');
  });

  it('leaves every grey readable on the real surfaces', () => {
    for (let level = 0; level < 256; level += 1) {
      const color = `#${level.toString(16).padStart(2, '0').repeat(3)}`;
      expect(contrast(parseHexColor(color)!, SURFACE[ground(color)])).toBeGreaterThan(4);
    }
  });

  it('counts the own background of the text as far as it covers the ground', () => {
    // Fully covered: the ground is seen only around the text, so it stays like the scene.
    expect(ground('#000000', '#ffffff', 1)).toBe('dark');
    expect(ground('#ffffff', '#000000', 1)).toBe('dark');
    // Half covered: black text on half white is read better with white behind it.
    expect(ground('#000000', '#ffffff', 0.5)).toBe('light');
    expect(ground('#ffffff', '#000000', 0.5)).toBe('dark');
    // A background with no opacity is not there.
    expect(ground('#000000', '#ffffff', 0)).toBe('light');
  });

  it('is dark for a colour it cannot read', () => {
    expect(ground('red')).toBe('dark');
    expect(ground('#000000', 'transparent', 1)).toBe('light');
  });
});
