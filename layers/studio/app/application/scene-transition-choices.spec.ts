import { describe, expect, it } from 'vitest';

import { sceneTransitionChoices } from './scene-transition-choices';

const checked = (current: Parameters<typeof sceneTransitionChoices>[0]) =>
  sceneTransitionChoices(current)
    .filter((item) => item.checked)
    .map((item) => item.key);

describe('sceneTransitionChoices', () => {
  it('lists Cut and the three fades', () => {
    expect(sceneTransitionChoices({ kind: 'cut' }).map((item) => item.choice)).toEqual([
      { kind: 'cut' },
      { kind: 'fade', durationMs: 300 },
      { kind: 'fade', durationMs: 500 },
      { kind: 'fade', durationMs: 1000 },
    ]);
  });

  it('checks the current choice', () => {
    expect(checked({ kind: 'cut' })).toEqual(['cut']);
    expect(checked({ kind: 'fade', durationMs: 500 })).toEqual(['fade-500']);
  });

  it('adds and checks a fade of another length', () => {
    const items = sceneTransitionChoices({ kind: 'fade', durationMs: 750 });
    expect(items.map((item) => item.key)).toEqual(['cut', 'fade-300', 'fade-500', 'fade-1000', 'fade-750']);
    expect(checked({ kind: 'fade', durationMs: 750 })).toEqual(['fade-750']);
  });

  it('checks nothing for a type the menu cannot set', () => {
    expect(checked({ kind: 'other', type: 'slide' })).toEqual([]);
  });
});
