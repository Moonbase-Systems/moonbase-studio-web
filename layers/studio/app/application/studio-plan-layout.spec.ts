import { describe, expect, it } from 'vitest';

import { parsePlanProjection, parsePlanSwitch, parseStudioLayout } from './studio-plan-layout';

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
