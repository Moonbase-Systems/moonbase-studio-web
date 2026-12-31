import { cn } from '~/utils/index';

import { inspectorFocusRingClass } from '../properties-inspector/inspector-control-classes';

export const planLabelClass = 'font-mono text-label uppercase text-on-surface-dim';
/** A unit keeps its case: `Mb/s` in capitals reads as megabytes. */
export const planUnitClass = 'font-mono text-label text-on-surface-dim';
export const planCaptionClass = 'font-sans text-body-x-sm text-on-surface-dim';
export const planGroupClass = 'flex flex-col gap-xxx-sm';

/** Outlined action button (add, remove). */
export const planButtonClass = cn(
  'font-sans text-body-sm text-on-surface h-control px-x-sm border border-line bg-transparent transition-colors duration-short hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:border-dashed disabled:text-on-surface-dim disabled:hover:border-line disabled:hover:text-on-surface-dim',
  inspectorFocusRingClass,
);

/** Segment of a button group. */
export const planSegmentClass = (active: boolean) =>
  cn(
    'font-sans text-body-sm h-control px-x-sm flex-1 border transition-colors duration-short',
    inspectorFocusRingClass,
    active
      ? 'border-accent text-accent'
      : 'border-line text-on-surface-dim hover:border-on-surface-dim hover:text-on-surface',
  );

/** Row of a list in the sidebar. */
export const planRowClass = (selected: boolean) =>
  cn(
    'h-row gap-xxx-sm px-xxx-sm flex w-full min-w-0 items-center justify-between text-left font-sans text-body-sm',
    'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent',
    selected ? 'bg-surface-container-high text-accent' : 'text-on-surface hover:bg-surface-container-high',
  );

const planToggleBaseClass = cn(
  'font-mono text-label uppercase h-control px-x-sm border transition-colors duration-short',
  inspectorFocusRingClass,
);

/** One of a group of exclusive choices (projection, layout): the accent marks the chosen one. */
export const planChoiceClass = (active: boolean) =>
  cn(planToggleBaseClass, active ? 'border-accent text-accent' : 'border-line text-on-surface-dim hover:text-accent');

/** An on/off switch of the plan (grid, cones): white when on. */
export const planSwitchClass = (active: boolean) =>
  cn(planToggleBaseClass, 'border-line hover:text-accent', active ? 'text-on-surface' : 'text-on-surface-dim');

/** Height of the plan and of the monitors in the "Live" layout (300 px, as in the mock-up). No size token is this tall, like the column widths of the view. */
export const planLiveHeightClass = 'h-[30rem]';

/** Window under 1780 px wide (monitors under the plan) and under 920 px tall: the plan hides in the "Live" layout (classes `max-[1779px]:[@media(max-height:919px)]:…`) and the hints give way. */
export const shortLiveScreenQuery = '(max-width: 1779px) and (max-height: 919px)';

/** A tab of the side panel. reka-ui marks the open tab with `data-state="active"`. */
export const planTabClass = cn(
  'font-mono text-label uppercase h-control flex-1 border-b border-transparent text-on-surface-dim transition-colors duration-short hover:text-accent',
  'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent',
  'data-[state=active]:border-accent data-[state=active]:text-accent',
);
