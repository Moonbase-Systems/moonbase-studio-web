import { LIMITS } from '@moonbase/commander-protocol';
import { describe, expect, it } from 'vitest';

import type { CommanderProfile, CommanderWidget } from '../models/commander-profile.domain';
import { newProfile } from './commander-profile-edits';
import {
  freePlace,
  SCREEN_GRID,
  SCREEN_LAYOUTS,
  shownWidgets,
  smallestOf,
  withLayout,
  withNewWidget,
  withoutWidget,
  withWidgetAt,
} from './commander-screen';

const profile = (changes: Partial<CommanderProfile> = {}): CommanderProfile => {
  const empty = newProfile([], 'Test');
  if (!empty) {
    throw new Error('no place for a profile');
  }
  return { ...empty, ...changes };
};

const cells = (widgets: readonly CommanderWidget[]) =>
  widgets.flatMap(({ column, row, columns, rows }) =>
    Array.from({ length: columns * rows }, (_, i) => `${column + (i % columns)}/${row + Math.floor(i / columns)}`),
  );

describe('commander screen', () => {
  it.each(SCREEN_LAYOUTS)('has a %s layout that fills the grid without an overlap', (layout) => {
    const widgets = shownWidgets(profile({ layout }));
    const taken = cells(widgets);
    expect(new Set(taken).size).toBe(taken.length);
    expect(taken).toHaveLength(SCREEN_GRID.columns * SCREEN_GRID.rows);
    for (const { kind, columns, rows } of widgets) {
      expect(columns).toBeGreaterThanOrEqual(smallestOf(kind).columns);
      expect(rows).toBeGreaterThanOrEqual(smallestOf(kind).rows);
    }
  });

  it('starts an own layout from the one on the screen and keeps it for later', () => {
    const own = withLayout(profile({ layout: 'audio' }), 'custom');
    expect(own.widgets).toEqual(shownWidgets(profile({ layout: 'audio' })));

    const changed = withoutWidget(own, 0);
    const back = withLayout(withLayout(changed, 'scenes'), 'custom');
    expect(back.widgets).toEqual(changed.widgets);
  });

  it('moves and resizes a widget only to a free place on the screen', () => {
    const start = profile({
      layout: 'custom',
      widgets: [
        { kind: 'stream', column: 0, row: 0, columns: 4, rows: 2 },
        { kind: 'power', column: 4, row: 0, columns: 3, rows: 2 },
      ],
    });
    expect(withWidgetAt(start, 0, { row: 2 }).widgets[0]).toMatchObject({ column: 0, row: 2 });
    expect(withWidgetAt(start, 1, { columns: 8 }).widgets[1]).toMatchObject({ columns: 8 });

    // Over the other one, off the screen, too small, and no change at all.
    expect(withWidgetAt(start, 0, { column: 2 })).toBe(start);
    expect(withWidgetAt(start, 1, { column: 10 })).toBe(start);
    expect(withWidgetAt(start, 0, { row: -1 })).toBe(start);
    expect(withWidgetAt(start, 0, { rows: 1 })).toBe(start);
    expect(withWidgetAt(start, 0, { column: 0 })).toBe(start);
  });

  it('puts a new widget in the first free place until the screen is full', () => {
    let next = profile({ layout: 'custom', widgets: [{ kind: 'scenes', column: 0, row: 0, columns: 12, rows: 4 }] });
    expect(freePlace(next.widgets, 'battery')).toEqual({ kind: 'battery', column: 0, row: 4, columns: 3, rows: 2 });
    for (let i = 0; i < 5; i += 1) {
      next = withNewWidget(next, 'battery');
    }
    expect(next.widgets).toHaveLength(5);
    expect(freePlace(next.widgets, 'battery')).toBeNull();
    expect(next.widgets.length).toBeLessThanOrEqual(LIMITS.widgets);
  });
});
