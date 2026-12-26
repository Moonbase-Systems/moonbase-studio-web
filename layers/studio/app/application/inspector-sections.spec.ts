import { describe, expect, it } from 'vitest';

import { allowedEffectTypesForElement } from '../models/effects';
import { inspectorCardTitleForRail, inspectorPanelsForRail, inspectorRailsForElementType } from './inspector-sections';

describe('inspectorRailsForElementType', () => {
  it('uses audio and filters rails for audio elements', () => {
    const rails = inspectorRailsForElementType('audioVisual');
    expect(rails.map((rail) => rail.id)).toEqual(['source', 'effects']);
  });

  it('gives text the appearance rail', () => {
    const rails = inspectorRailsForElementType('text');
    expect(rails.map((rail) => rail.id)).toEqual(['source', 'transform', 'effects']);
    expect(rails[2]?.labelKey).toBe('studio.properties.rails.appearance');
  });

  it('uses shape, transform and appearance rails for shapes', () => {
    const rails = inspectorRailsForElementType('shape');
    expect(rails.map((rail) => rail.id)).toEqual(['source', 'transform', 'effects']);
    expect(rails[0]?.labelKey).toBe('studio.properties.rails.shape');
  });

  it('uses animation, transform and appearance rails for animations', () => {
    const rails = inspectorRailsForElementType('animation');
    expect(rails.map((rail) => rail.id)).toEqual(['source', 'transform', 'effects']);
    expect(rails[0]?.labelKey).toBe('studio.properties.rails.animation');
  });

  it('uses three rails for visual elements without a separate crop rail', () => {
    const rails = inspectorRailsForElementType('image').map((rail) => rail.id);
    expect(rails).toEqual(['source', 'transform', 'effects']);
    expect(rails).not.toContain('crop');
  });

  it('keeps the filters rail title for audio and names the visual one appearance', () => {
    expect(inspectorCardTitleForRail('effects', 'audioVisual')).toBe('studio.properties.cardTitles.filters');
    expect(inspectorCardTitleForRail('effects', 'image')).toBe('studio.properties.cardTitles.appearance');
  });

  it('gives the appearance rail to every type that takes effects, and to no other', () => {
    const types = ['camera', 'screen', 'image', 'video', 'text', 'shape', 'browser', 'animation', 'overlay'] as const;
    for (const type of [...types, 'audioVisual'] as const) {
      const hasAppearance = inspectorRailsForElementType(type).some(
        (rail) => rail.labelKey === 'studio.properties.rails.appearance',
      );
      expect(hasAppearance, type).toBe(allowedEffectTypesForElement(type).length > 0);
    }
  });

  it('maps transform rail to a single transform panel', () => {
    expect(inspectorPanelsForRail('text', 'transform')).toEqual(['transform']);
    expect(inspectorPanelsForRail('image', 'transform')).toEqual(['transform']);
  });

  it('maps source rail to the primary card for each type', () => {
    expect(inspectorPanelsForRail('text', 'source')).toEqual(['textPrimary']);
    expect(inspectorPanelsForRail('screen', 'source')).toEqual(['visualFit']);
    expect(inspectorPanelsForRail('video', 'source')).toEqual(['videoPlayback']);
  });
});
