import { describe, expect, it } from 'vitest';

import type { Tour, TourStep } from '../models/tour.domain';
import {
  backward,
  canGoForward,
  forward,
  fulfil,
  isFirstStep,
  isLastStep,
  resumeRun,
  sameExternalStep,
  settle,
  startRun,
  stepStatuses,
  type TourFacts,
  tourNow,
  withoutOmitted,
} from './tour-engine';

const step = (id: string, more: Partial<TourStep> = {}): TourStep => ({
  id,
  titleKey: `${id}.title`,
  bodyKey: `${id}.body`,
  ...more,
});

const tour: Tour = {
  id: 'trial',
  nameKey: 'name',
  project: 'current',
  steps: [
    step('intro'),
    step('add', { waitFor: 'added' }),
    step('program', { requires: ['bridge'] }),
    step('end', { requires: ['camera'] }),
  ],
};

const facts = (met: string[], done: string[] = [], known = ['added']): TourFacts => ({
  unmet: ({ requires }) => {
    const name = requires?.find((item) => !met.includes(item));
    return name ? { reasonKey: `why.${name}` } : null;
  },
  fulfilled: ({ waitFor }) => (waitFor && known.includes(waitFor) ? done.includes(waitFor) : null),
});

const all = facts(['bridge', 'camera']);
const at = (stepId: string, phase: 'info' | 'waiting' | 'done' = 'info') => ({
  tourId: 'trial',
  stepId,
  phase,
  omitted: [] as string[],
});

describe('tour engine', () => {
  it('goes through the steps and ends after the last one', () => {
    const intro = startRun(tour, all);
    expect(intro).toEqual(at('intro'));
    const add = forward(tour, at('intro'), all);
    expect(add).toEqual(at('add', 'waiting'));
    expect(forward(tour, at('program'), all)).toEqual(at('end'));
    expect(forward(tour, at('end'), all)).toBeNull();
  });

  it('opens a step as done when its action was done before', () => {
    expect(forward(tour, at('intro'), facts([], ['added']))).toEqual(at('add', 'done'));
  });

  it('asks for nothing when nobody registered the condition', () => {
    expect(forward(tour, at('intro'), facts([], [], []))).toEqual(at('add', 'info'));
  });

  it('marks only a waiting step as just done', () => {
    expect(fulfil(at('add', 'waiting')).phase).toBe('just-done');
    expect(fulfil(at('add', 'done')).phase).toBe('done');
    expect(fulfil(at('intro')).phase).toBe('info');
  });

  it('passes over a step without its requirement in both directions', () => {
    const noBridge = facts(['camera']);
    expect(forward(tour, at('add', 'done'), noBridge)).toEqual(at('end'));
    expect(backward(tour, at('end'), noBridge)).toEqual(at('add', 'waiting'));
  });

  it('knows the first and the last step that can be done', () => {
    const nothing = facts([]);
    expect(isLastStep(tour, at('add'), nothing)).toBe(true);
    expect(isLastStep(tour, at('add'), all)).toBe(false);
    expect(isFirstStep(tour, at('intro'), all)).toBe(true);
    expect(isFirstStep(tour, at('add'), all)).toBe(false);
    expect(backward(tour, at('intro'), all)).toEqual(at('intro'));
  });

  it('holds Next on a waiting step, unless the step lost its requirement', () => {
    const waiting: Tour = { ...tour, steps: [step('only', { waitFor: 'added', requires: ['bridge'] })] };
    expect(canGoForward(waiting, at('only', 'waiting'), all)).toBe(false);
    expect(canGoForward(waiting, at('only', 'waiting'), facts([]))).toBe(true);
    expect(canGoForward(waiting, at('only', 'done'), all)).toBe(true);
  });

  it('resumes on the remembered step, or on the nearest one that can be done', () => {
    expect(resumeRun(tour, 'program', all)).toEqual(at('program'));
    expect(resumeRun(tour, 'program', facts(['camera']))).toEqual(at('end'));
    expect(resumeRun(tour, 'end', facts([]))).toEqual(at('add', 'waiting'));
    expect(resumeRun(tour, 'gone', all)).toEqual(at('intro'));
  });

  it('does not open a tour without a step that can be done', () => {
    const blocked: Tour = { ...tour, steps: [step('only', { requires: ['bridge'] })] };
    expect(startRun(blocked, facts([]))).toBeNull();
    expect(resumeRun(blocked, 'only', facts([]))).toBeNull();
  });

  it('lists every step with its place and the reason it is greyed', () => {
    expect(
      stepStatuses(tour, 'add', facts(['camera'])).map(({ position, current, available, reasonKey }) => ({
        position,
        current,
        available,
        reasonKey,
      })),
    ).toEqual([
      { position: 1, current: false, available: true, reasonKey: null },
      { position: 2, current: true, available: true, reasonKey: null },
      { position: 3, current: false, available: false, reasonKey: 'why.bridge' },
      { position: 4, current: false, available: true, reasonKey: null },
    ]);
  });

  it('compares external steps by what they show', () => {
    const shown = { stepId: 'live-scene', index: 8, total: 9, label: 'Controller · step 8 of 9' };
    expect(sameExternalStep(shown, { ...shown })).toBe(true);
    expect(sameExternalStep(shown, { ...shown, total: 8 })).toBe(false);
    expect(sameExternalStep(null, shown)).toBe(false);
    expect(sameExternalStep(null, null)).toBe(true);
  });

  describe('a step the tour goes without when its action is already done', () => {
    const asks: Tour = {
      ...tour,
      steps: [step('first', { waitFor: 'added', omitIfDone: true }), step('list'), step('end')],
    };

    it('is left out when the tour opens after the action', () => {
      const run = startRun(asks, facts([], ['added']));
      expect(run).toMatchObject({ stepId: 'list', omitted: ['first'] });
      expect(tourNow(asks, facts([], ['added'])).steps.map(({ id }) => id)).toEqual(['list', 'end']);
    });

    it('stays in the run that asked for it, also when that run comes back', () => {
      const run = startRun(asks, facts([]));
      expect(run).toMatchObject({ stepId: 'first', phase: 'waiting', omitted: [] });
      if (!run) {
        return;
      }
      const list = forward(asks, run, facts([], ['added']));
      expect(list).toMatchObject({ stepId: 'list', omitted: [] });
      expect(withoutOmitted(asks, []).steps).toHaveLength(3);
      expect(resumeRun(asks, 'list', facts([], ['added']), [])).toMatchObject({ omitted: [] });
    });

    it('starts the tour over when it was left on such a step and the action is done since', () => {
      expect(resumeRun(asks, 'first', facts([], ['added']))).toMatchObject({ stepId: 'list' });
    });
  });

  it('takes a step as done when only its preparation showed that', () => {
    expect(settle(tour, at('add', 'waiting'), facts([], ['added']))).toEqual(at('add', 'done'));
    expect(settle(tour, at('add', 'waiting'), facts([]))).toEqual(at('add', 'waiting'));
    const intro = at('intro');
    expect(settle(tour, intro, facts([], ['added']))).toBe(intro);
  });
});
