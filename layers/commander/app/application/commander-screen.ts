import { LIMITS } from '@moonbase/commander-protocol';

import type {
  CommanderProfile,
  CommanderScreenLayout,
  CommanderWidget,
  CommanderWidgetKind,
} from '../models/commander-profile.domain';

/** The session view of the 7 inch screen: widgets on a grid. The device skips a widget that leaves it. */
export const SCREEN_GRID = { columns: 12, rows: 6 } as const;

export const WIDGET_KINDS: readonly CommanderWidgetKind[] = [
  'scenes',
  'stream',
  'recording',
  'director',
  'levels',
  'power',
  'battery',
  'link',
  'profile',
];

/** The smallest size in which the device still shows the whole content of a widget. */
const SMALLEST: Record<CommanderWidgetKind, { columns: number; rows: number }> = {
  scenes: { columns: 4, rows: 2 },
  stream: { columns: 3, rows: 2 },
  recording: { columns: 3, rows: 2 },
  director: { columns: 3, rows: 2 },
  levels: { columns: 4, rows: 2 },
  power: { columns: 3, rows: 2 },
  battery: { columns: 3, rows: 2 },
  link: { columns: 3, rows: 2 },
  profile: { columns: 3, rows: 2 },
};

export const smallestOf = (kind: CommanderWidgetKind) => SMALLEST[kind];

const widget = (
  kind: CommanderWidgetKind,
  column: number,
  row: number,
  columns: number,
  rows: number,
): CommanderWidget => ({ kind, column, row, columns, rows });

/** The ready layouts live in the firmware. These are their copies, for the picture and as a start for an own one. */
const READY: Record<Exclude<CommanderScreenLayout, 'custom'>, readonly CommanderWidget[]> = {
  factory: [
    widget('scenes', 0, 0, 8, 3),
    widget('stream', 8, 0, 4, 2),
    widget('director', 8, 2, 4, 2),
    widget('recording', 8, 4, 4, 2),
    widget('levels', 0, 3, 8, 3),
  ],
  scenes: [
    widget('scenes', 0, 0, 12, 4),
    widget('stream', 0, 4, 4, 2),
    widget('recording', 4, 4, 4, 2),
    widget('director', 8, 4, 4, 2),
  ],
  audio: [widget('levels', 0, 0, 12, 4), widget('scenes', 0, 4, 8, 2), widget('stream', 8, 4, 4, 2)],
  director: [
    widget('director', 0, 0, 6, 3),
    widget('scenes', 6, 0, 6, 3),
    widget('levels', 0, 3, 8, 3),
    widget('stream', 8, 3, 4, 3),
  ],
};

export const SCREEN_LAYOUTS: readonly CommanderScreenLayout[] = ['factory', 'scenes', 'audio', 'director', 'custom'];

/** What the screen shows. The device takes the factory layout when an own one is empty. */
export const shownWidgets = ({
  layout,
  widgets,
}: Pick<CommanderProfile, 'layout' | 'widgets'>): readonly CommanderWidget[] => {
  if (layout !== 'custom') {
    return READY[layout];
  }
  return widgets.length > 0 ? widgets : READY.factory;
};

/** An own layout starts from what is on the screen, unless the profile has one already. */
export const withLayout = (profile: CommanderProfile, layout: CommanderScreenLayout): CommanderProfile => {
  if (layout === profile.layout) {
    return profile;
  }
  const widgets = layout === 'custom' && profile.widgets.length === 0 ? [...shownWidgets(profile)] : profile.widgets;
  return { ...profile, layout, widgets };
};

const overlap = (left: CommanderWidget, right: CommanderWidget): boolean =>
  left.column < right.column + right.columns &&
  right.column < left.column + left.columns &&
  left.row < right.row + right.rows &&
  right.row < left.row + left.rows;

const inside = ({ kind, column, row, columns, rows }: CommanderWidget): boolean =>
  column >= 0 &&
  row >= 0 &&
  columns >= SMALLEST[kind].columns &&
  rows >= SMALLEST[kind].rows &&
  column + columns <= SCREEN_GRID.columns &&
  row + rows <= SCREEN_GRID.rows;

const fits = (candidate: CommanderWidget, others: readonly CommanderWidget[]): boolean =>
  inside(candidate) && !others.some((other) => overlap(candidate, other));

/** Moves or resizes one widget of an own layout. A place that is taken or off the screen changes nothing. */
export const withWidgetAt = (
  profile: CommanderProfile,
  index: number,
  change: Partial<Omit<CommanderWidget, 'kind'>>,
): CommanderProfile => {
  const before = profile.widgets[index];
  if (!before) {
    return profile;
  }
  const next = { ...before, ...change };
  const same =
    next.column === before.column &&
    next.row === before.row &&
    next.columns === before.columns &&
    next.rows === before.rows;
  const others = profile.widgets.filter((_, other) => other !== index);
  return same || !fits(next, others)
    ? profile
    : { ...profile, widgets: profile.widgets.map((item, other) => (other === index ? next : item)) };
};

/** The first free place for a widget, in its smallest size. `null` when the screen is full. */
export const freePlace = (widgets: readonly CommanderWidget[], kind: CommanderWidgetKind): CommanderWidget | null => {
  if (widgets.length >= LIMITS.widgets) {
    return null;
  }
  const { columns, rows } = SMALLEST[kind];
  for (let row = 0; row + rows <= SCREEN_GRID.rows; row += 1) {
    for (let column = 0; column + columns <= SCREEN_GRID.columns; column += 1) {
      const candidate = widget(kind, column, row, columns, rows);
      if (fits(candidate, widgets)) {
        return candidate;
      }
    }
  }
  return null;
};

export const withNewWidget = (profile: CommanderProfile, kind: CommanderWidgetKind): CommanderProfile => {
  const place = freePlace(profile.widgets, kind);
  return place ? { ...profile, widgets: [...profile.widgets, place] } : profile;
};

export const withoutWidget = (profile: CommanderProfile, index: number): CommanderProfile => ({
  ...profile,
  widgets: profile.widgets.filter((_, other) => other !== index),
});
