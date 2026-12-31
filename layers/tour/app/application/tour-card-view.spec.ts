import { describe, expect, it } from 'vitest';

import type { TourStepStatus } from '../models/tour.domain';
import { tourCardState, tourCardWidget, tourPlace, tourSpotlightMode } from './tour-card-view';

const status = (position: number, current: boolean): TourStepStatus => ({
  step: { id: `step-${position}`, titleKey: 'title', bodyKey: 'body' },
  position,
  current,
  available: true,
  reasonKey: null,
});

describe('tourCardState', () => {
  it('follows the phase of a step that can be done', () => {
    expect(tourCardState('info', true)).toBe('info');
    expect(tourCardState('waiting', true)).toBe('waiting');
    expect(tourCardState('done', true)).toBe('done');
    expect(tourCardState('just-done', true)).toBe('done');
  });

  it('tells about a requirement lost in the step, unless its action is done', () => {
    expect(tourCardState('info', false)).toBe('unavailable');
    expect(tourCardState('waiting', false)).toBe('unavailable');
    expect(tourCardState('just-done', false)).toBe('done');
  });
});

describe('tourSpotlightMode', () => {
  it('keeps the element open after the action too', () => {
    expect(tourSpotlightMode('info')).toBe('block');
    expect(tourSpotlightMode('waiting')).toBe('interact');
    expect(tourSpotlightMode('just-done')).toBe('interact');
    expect(tourSpotlightMode('done')).toBe('interact');
  });

  it('blocks the page in a step of another device', () => {
    expect(tourSpotlightMode(null)).toBe('block');
  });
});

describe('tourCardWidget', () => {
  it('shows the controls only together with the text of the step', () => {
    expect(tourCardWidget('Move the fader.', 'hand')).toBe('hand');
    expect(tourCardWidget('Move the fader.', null)).toBeNull();
    expect(tourCardWidget(undefined, 'hand')).toBeNull();
  });
});

describe('tourPlace', () => {
  it('counts from the step the tour was left on', () => {
    expect(tourPlace([status(1, false), status(2, true), status(3, false)])).toEqual({ n: 2, total: 3 });
  });

  it('starts over without that step', () => {
    expect(tourPlace([status(1, false), status(2, false)])).toEqual({ n: 1, total: 2 });
  });
});
