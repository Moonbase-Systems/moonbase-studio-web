import { describe, expect, it } from 'vitest';

import type { StudioItemRef } from '../models/editor.domain';
import {
  panelTabAfterSelection,
  parsePlanProjection,
  parsePlanSwitch,
  parseStudioLayout,
  parseStudioPanelTab,
} from './studio-plan-layout';

describe('parsePlanProjection', () => {
  it('reads top, and anything else as perspective', () => {
    expect(parsePlanProjection('top')).toBe('top');
    expect(parsePlanProjection(null)).toBe('perspective');
    expect(parsePlanProjection('x')).toBe('perspective');
  });
});

describe('parsePlanSwitch', () => {
  it('is off only when off is stored', () => {
    expect(parsePlanSwitch('off')).toBe('off');
    expect(parsePlanSwitch(null)).toBe('on');
    expect(parsePlanSwitch('on')).toBe('on');
    expect(parsePlanSwitch('x')).toBe('on');
  });
});

describe('parseStudioLayout', () => {
  it('opens the plan only for plan, anything else is live', () => {
    expect(parseStudioLayout(null)).toBe('live');
    expect(parseStudioLayout('plan')).toBe('plan');
    expect(parseStudioLayout('live')).toBe('live');
    expect(parseStudioLayout('Plan')).toBe('live');
    expect(parseStudioLayout('')).toBe('live');
  });
});

describe('parseStudioPanelTab', () => {
  it('reads the three tabs, anything else is element', () => {
    expect(parseStudioPanelTab('element')).toBe('element');
    expect(parseStudioPanelTab('director')).toBe('director');
    expect(parseStudioPanelTab('packages')).toBe('packages');
    expect(parseStudioPanelTab(null)).toBe('element');
    expect(parseStudioPanelTab('inspector')).toBe('element');
  });
});

describe('panelTabAfterSelection', () => {
  const cameraA: StudioItemRef = { kind: 'camera', id: 'a' };
  const cameraB: StudioItemRef = { kind: 'camera', id: 'b' };

  it('opens element when an item is picked', () => {
    expect(panelTabAfterSelection('director', null, cameraA)).toBe('element');
    expect(panelTabAfterSelection('packages', cameraA, cameraB)).toBe('element');
  });

  it('treats another kind with the same id as another item', () => {
    expect(panelTabAfterSelection('director', cameraA, { kind: 'person', id: 'a' })).toBe('element');
  });

  it('keeps the tab for the same item, also as a new object after undo', () => {
    expect(panelTabAfterSelection('director', cameraA, { kind: 'camera', id: 'a' })).toBe('director');
  });

  it('keeps the tab when the selection is cleared', () => {
    expect(panelTabAfterSelection('director', cameraA, null)).toBe('director');
    expect(panelTabAfterSelection('element', null, null)).toBe('element');
  });
});
